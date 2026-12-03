import importlib.util
import json
from pathlib import Path
import unittest
from types import SimpleNamespace
from unittest.mock import patch
from urllib.parse import urlsplit


spec = importlib.util.spec_from_file_location("workspace", Path(__file__).with_name("check-coach-workspace.py"))
workspace = importlib.util.module_from_spec(spec)
spec.loader.exec_module(workspace)


def value(item):
    if isinstance(item, bool):
        return {"booleanValue": item}
    if isinstance(item, int):
        return {"integerValue": str(item)}
    if isinstance(item, list):
        return {"arrayValue": {"values": [value(x) for x in item]}}
    if isinstance(item, dict):
        return {"mapValue": {"fields": {k: value(v) for k, v in item.items()}}}
    return {"stringValue": item}


class SchoolMetadataTest(unittest.TestCase):
    def setUp(self):
        self.args = SimpleNamespace(project="fixture", organization="school", team=["varsity", "jv"], gcloud="unused")
        staff = dict(firstName="Coach", lastName="Tester", role="coach", teamIds=list(self.args.team))
        self.docs = {
            "organizations/school": dict(schemaVersion=2, memberUIDs=["test-uid"]),
            "teams/varsity": dict(organizationId="school"), "teams/jv": dict(organizationId="school"),
            "coachWorkspacePolicies/school": dict(schemaVersion=1, organizationId="school", teamHolds={}),
            "organizations/school/staffProfiles/test-profile": dict(staff, status="pending"),
            "organizations/school/members/test-uid": dict(staff, status="active", userUID="test-uid", staffProfileId="test-profile"),
            "clubStaffInvitations/test-invite": dict(staff, organizationId="school", status="pending", expiresAtMillis=1,
                                                    staffProfileId="test-profile", grantId="test-grant", targetUID="test-uid"),
            "accountAccessGrants/test-grant": dict(staff, organizationId="school", purpose="staff_activation",
                                                  status="pending", expiresAtMillis=1, targetUID="test-uid"),
        }

    def inventory(self):
        def read(url, token, data=None):
            path = urlsplit(url).path.split("/documents", 1)[1].strip("/")
            if data is None:
                if path not in self.docs:
                    return None
                return {"fields": value(self.docs[path])["mapValue"]["fields"]}
            self.assertTrue(path.endswith(":runQuery"))
            collection = data["structuredQuery"]["from"][0]["collectionId"]
            parent = path.removesuffix(":runQuery")
            folder = "/".join(filter(None, [parent, collection]))
            return [{"document": {"name": key, "fields": value(row)["mapValue"]["fields"]}}
                    for key, row in self.docs.items() if key.rpartition("/")[0] == folder]

        with patch.object(workspace, "request", read), patch.object(workspace.subprocess, "check_output", return_value="mock"):
            result = workspace.inspect(self.args, "Coach", "Tester")
        self.assertNotIn("test-uid", json.dumps(result))
        return result

    def test_pending_profile_and_expired_link_are_distinct_from_active_membership(self):
        result = self.inventory()
        self.assertEqual(result["matching_profiles"], [{"status": "pending", "exact_teams": True}])
        self.assertEqual(result["invitations"][0]["status"], "expired")
        self.assertEqual(result["invitations"][0]["linked_activation"], "expired")
        self.assertTrue(result["active_in_school_index"])
        self.assertTrue(all(team["policy_allows_active_coach"] for team in result["teams_in_argument_order"]))
        self.assertFalse(any(team["approved_report_metadata"] for team in result["teams_in_argument_order"]))

    def test_scoped_hold_and_removed_policy(self):
        self.docs["coachWorkspacePolicies/school"]["teamHolds"]["jv"] = ["test-uid"]
        self.assertEqual([t["policy_allows_active_coach"] for t in self.inventory()["teams_in_argument_order"]], [True, False])
        del self.docs["coachWorkspacePolicies/school"]
        self.assertFalse(any(t["policy_allows_active_coach"] for t in self.inventory()["teams_in_argument_order"]))

    def test_inactive_or_wrong_owner_membership(self):
        self.docs["organizations/school/members/test-uid"]["userUID"] = "other"
        self.assertEqual(self.inventory()["active_coach_memberships_with_exact_teams"], 0)
        self.docs["organizations/school/members/test-uid"].update(userUID="test-uid", status="inactive")
        self.assertFalse(self.inventory()["active_in_school_index"])
