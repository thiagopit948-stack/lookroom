export type NotificationKind =
  | 'post_liked'
  | 'post_commented'
  | 'new_follower'
  | 'level_up'
  | 'achievement_unlocked'
  | 'mission_reward_ready'
  | 'moderation_notice';

export interface UserNotification {
  readonly id: string;
  readonly recipientId: string;
  readonly kind: NotificationKind;
  readonly referenceId: string | null;
  readonly readAt: string | null;
  readonly createdAt: string;
}
