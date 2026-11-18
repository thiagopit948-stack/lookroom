export type UserSystemRole = 'user' | 'moderator' | 'admin';

export type ReportTargetType = 'profile' | 'post' | 'comment';

export type ReportReasonCode =
  | 'spam_or_scam'
  | 'harassment'
  | 'inappropriate_content'
  | 'impersonation'
  | 'intellectual_property'
  | 'minor_safety_concern';

export type ModerationStatus = 'pending' | 'under_review' | 'resolved_actioned' | 'dismissed';
