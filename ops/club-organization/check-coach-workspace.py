"""Read school workspace metadata using the operator's gcloud credentials. No writes."""
import argparse
import datetime
import getpass
import json
import re
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request


def valid_segment(value):
    return isinstance(value, str) and bool(re.fullmatch(r"[A-Za-z0-9_-]{1,128}", value))


def segment(value):
    if not valid_segment(value):
        raise ValueError("Invalid project or document identifier.")
    return value


def request(url, token, data=None):
    body = json.dumps(data).encode() if data is not None else None
    headers = {"Authorization": "Bearer " + token, "Content-Type": "application/json"}
    try:
        with urllib.request.urlopen(urllib.request.Request(url, body, headers), timeout=15) as response:
            return json.load(response)
    except urllib.error.HTTPError as error:
        if error.code == 404 and data is None:
            return None
        raise ValueError(f"Read failed (HTTP {error.code}). Check the project and operator access.") from None


def firestore_value(value):
    tag, body = next(iter(value.items()))
    if tag == "mapValue":
        return {k: firestore_value(v) for k, v in body.get("fields", {}).items()}
    if tag == "arrayValue":
        return [firestore_value(v) for v in body.get("values", [])]
    return int(body) if tag == "integerValue" else body


def fields(doc):
    return {k: firestore_value(v) for k, v in doc.get("fields", {}).items()}


def inspect(args, first, last):
    project, org = segment(args.project), segment(args.organization)
    teams = [segment(team) for team in args.team]
    if len(set(teams)) != len(teams):
        raise ValueError("Specify each confirmed team just once.")
    token = subprocess.check_output([args.gcloud, "auth", "print-access-token"],
                                    text=True, stderr=subprocess.DEVNULL).strip()
    root = f"https://firestore.googleapis.com/v1/projects/{project}/databases/(default)/documents"
    now = datetime.datetime.now(datetime.timezone.utc)

    def document(path, mask):
        query = urllib.parse.urlencode([("mask.fieldPaths", key) for key in mask.split()])
        doc = request(f"{root}/{path}?{query}", token)
        return None if doc is None else fields(doc)

    def matching_staff(parent, collection, field, scope, mask):
        query = {
            "from": [{"collectionId": collection}],
            "select": {"fields": [{"fieldPath": key} for key in mask.split()]},
            "where": {"fieldFilter": {"field": {"fieldPath": field}, "op": "EQUAL",
                                      "value": {"stringValue": scope}}}, "limit": 201,
        }
        docs = [item["document"] for item in request(root + parent + ":runQuery", token,
                {"structuredQuery": query}) if "document" in item]
        if len(docs) == 201:
            raise ValueError("Result limit reached. Reconcile the coach in Admin.")
        results = []
        for doc in docs:
            row = fields(doc)
            if (row.get("firstName", "").casefold(), row.get("lastName", "").casefold()) == (first.casefold(), last.casefold()):
                results.append((doc["name"].rsplit("/", 1)[-1], row))
        return results

    def exact_scope(row):
        return row.get("role") == "coach" and set(row.get("teamIds", [])) == set(teams)

    def effective(row):
        status = row.get("status")
        if status == "pending" and "expiresAtMillis" in row and row["expiresAtMillis"] <= now.timestamp() * 1000:
            return "expired"
        return status if status in {"pending", "active", "inactive", "claimed", "consuming", "completed", "revoked", "blocked"} else "unknown"

    organization = document("organizations/" + org, "schemaVersion memberUIDs")
    if not organization or organization.get("schemaVersion") != 2:
        raise ValueError("Organization missing or incompatible. Recheck the private school identifier.")
    prefix = "/organizations/" + org
    attrs = "firstName lastName role teamIds status"
    profiles = matching_staff(prefix, "staffProfiles", "role", "coach", attrs)
    members = matching_staff(prefix, "members", "role", "coach", attrs + " userUID staffProfileId")
    invites = matching_staff("", "clubStaffInvitations", "organizationId", org,
                             attrs + " grantId targetUID expiresAtMillis staffProfileId")
    policy = document("coachWorkspacePolicies/" + org, "schemaVersion organizationId teamHolds")
    holds = policy.get("teamHolds") if policy else None
    policy_shape_matches = bool(policy and policy.get("schemaVersion") == 1 and policy.get("organizationId") == org
                        and isinstance(holds, dict) and all(
                            valid_segment(key) and (value is True or isinstance(value, list) and all(valid_segment(uid) for uid in value))
                            for key, value in holds.items()))
    profile_ids = {key for key, row in profiles if exact_scope(row)}
    active_uids = [key for key, row in members if exact_scope(row) and row.get("status") == "active"
                   and row.get("userUID") == key and row.get("staffProfileId") in profile_ids]
    result = {
        "checked_utc": now.isoformat(timespec="seconds"),
        "canonical_school": True, "school_policy_shape_matches": policy_shape_matches,
        "matching_profiles": [{"status": effective(row), "exact_teams": exact_scope(row)} for _, row in profiles],
        "active_coach_memberships_with_exact_teams": len(active_uids),
        "active_in_school_index": len(active_uids) == 1 and active_uids[0] in organization.get("memberUIDs", []),
        "invitations": [], "teams_in_argument_order": [],
    }
    for _, row in invites:
        item = {"status": effective(row), "exact_teams": exact_scope(row)}
        if item["exact_teams"] and row.get("staffProfileId") in profile_ids and row.get("grantId"):
            grant = document("accountAccessGrants/" + segment(row["grantId"]),
                             "purpose targetUID organizationId role teamIds status expiresAtMillis")
            linked = bool(grant and grant.get("purpose") == "staff_activation" and grant.get("targetUID")
                          and grant["targetUID"] == row.get("targetUID") and grant.get("organizationId") == org and exact_scope(grant))
            item["linked_activation"] = effective(grant) if linked else "missing-or-mismatched"
            if linked:
                uid = segment(grant["targetUID"])
                member = document(f"organizations/{org}/members/{uid}", "role teamIds status userUID")
                item["bound_active_membership"] = bool(member and member.get("userUID") == uid
                                                      and member.get("status") == "active" and exact_scope(member))
        result["invitations"].append(item)
    for team in teams:
        owner = document("teams/" + team, "organizationId")
        snapshot = document("coachTeamReports/" + team, "approved schemaVersion organizationId teamId")
        allowed = bool(policy_shape_matches and len(active_uids) == 1 and holds.get(team) is not True
                       and active_uids[0] not in holds.get(team, []))
        result["teams_in_argument_order"].append({
            "belongs_to_school": bool(owner and owner.get("organizationId") == org),
            "policy_allows_active_coach": allowed,
            "approved_report_metadata": bool(snapshot and snapshot.get("approved") is True and snapshot.get("schemaVersion") == 1
                                             and snapshot.get("organizationId") == org and snapshot.get("teamId") == team),
        })
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--project", required=True)
    parser.add_argument("--organization", required=True)
    parser.add_argument("--team", action="append", required=True, help="Repeat for each confirmed team, in review order.")
    parser.add_argument("--gcloud", default="gcloud", help="Path to the official Google Cloud CLI.")
    args = parser.parse_args()
    first = getpass.getpass("Verified coach first name: ").strip()
    last = getpass.getpass("Verified coach last name: ").strip()
    if not first or not last:
        parser.error("Enter both names from the school's verified staff record.")
    try:
        result = inspect(args, first, last)
    except (OSError, ValueError, subprocess.CalledProcessError) as error:
        print(f"Preflight incomplete: {error}", file=sys.stderr)
        return 2
    print(json.dumps(result, indent=2))
    ready = result["active_in_school_index"] and all(t["belongs_to_school"] and t["policy_allows_active_coach"]
                                                       for t in result["teams_in_argument_order"])
    return 0 if ready else 1


if __name__ == "__main__":
    sys.exit(main())
