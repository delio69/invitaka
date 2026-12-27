export interface WeddingSite {
  id: string;
  coupleNames: string;
  weddingDate: string;
  templateId: string;
  createdAt: any;
  ownerId: string;
  heroImage?: string;
  coverImage?: string;
  slug?: string;
  isPublished?: boolean;
  isTemplate?: boolean;
  role?: string;
  maxPax?: number;
}
