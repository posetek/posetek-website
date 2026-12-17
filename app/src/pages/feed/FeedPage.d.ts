import type { ReactElement } from "react";
import type { SocialActivity, SocialContext, SocialPreferences } from "./contracts";

export interface ActivityCardProps {
  activity: SocialActivity;
  shareWorkouts?: boolean;
  sharingRevision?: string | null;
  organizationId?: string;
  preview: boolean;
  onAccessError?(error: unknown, deniedActivityId?: string): void;
  onChange(activity: SocialActivity): void;
  onPerson(playerId: string): void;
}

/** /feed and /feed.html share this page. ?preview=1 uses sample data only. */
export default function FeedPage(props?: { embedded?: boolean; organizationId?: string; onNavigatePlayer?: (playerId: string) => void }): ReactElement;
export function ActivityCard(props: ActivityCardProps): ReactElement;
export function SharingSettings(props: {
  context: Pick<SocialContext, "uid" | "playerId"> & {
    enabled?: boolean;
    preferences: Omit<SocialPreferences, "shareWorkouts"> & { shareWorkouts?: boolean };
    sharingRevision?: string | null;
  };
  organizationId?: string;
  preview: boolean;
  onSave(preferences: SocialPreferences, sharingRevision: string): void;
}): ReactElement;
