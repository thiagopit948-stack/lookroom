export type CosmeticCategory =
  | 'avatar_frame'
  | 'banner'
  | 'background'
  | 'theme'
  | 'visual_effect'
  | 'name_style'
  | 'title'
  | 'cosmetic_badge'
  | 'decoration'
  | 'thematic_bundle';

export type CosmeticOwnershipPolicy = 'permanent' | 'subscription_plus_active';

export interface ShopCatalogItem {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly category: CosmeticCategory;
  readonly priceLookCoins: number;
  readonly ownershipPolicy: CosmeticOwnershipPolicy;
  readonly minLevelRequired: number;
  readonly requiresPlusSubscription: boolean;
  readonly isAvailable: boolean;
}
