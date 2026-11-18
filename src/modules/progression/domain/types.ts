export type FashionXpSource =
  | 'eligible_look_published'
  | 'mission_completed'
  | 'seasonal_event_participation'
  | 'achievement_unlocked'
  | 'qualified_community_activity';

export type MissionType = 'daily' | 'weekly' | 'special' | 'seasonal' | 'permanent_achievement';

export interface UserProgressionSnapshot {
  readonly userId: string;
  readonly currentLevel: number;
  readonly totalFashionXp: number;
  readonly xpIntoCurrentLevel: number;
  readonly xpRequiredForNextLevel: number;
}
