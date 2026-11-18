export type ProfileVisibility = 'public' | 'followers_only';

export interface PublicProfileIdentity {
  readonly id: string;
  readonly username: string;
  readonly displayName: string;
  readonly bio: string | null;
  readonly avatarUrl: string | null;
  readonly bannerUrl: string | null;
  readonly level: number;
  readonly followersCount: number;
  readonly followingCount: number;
  readonly postsCount: number;
  readonly visibility: ProfileVisibility;
}
