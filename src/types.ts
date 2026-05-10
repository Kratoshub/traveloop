export type Screen =
  | 'dashboard'
  | 'my-trips'
  | 'create-trip'
  | 'builder'
  | 'itinerary'
  | 'city-search'
  | 'activity-search'
  | 'budget'
  | 'packing'
  | 'community'
  | 'notes'
  | 'profile'
  | 'analytics'
  | 'public';

export type TripStatus = 'planning' | 'upcoming' | 'completed';
export type Visibility = 'private' | 'public';

export interface City {
  id: string;
  name: string;
  country: string;
  region: string;
  costIndex: number;
  popularity: number;
  tags: string[];
  description: string;
}

export interface Activity {
  id: string;
  name: string;
  category: string;
  duration: string;
  cost: number;
  city: string;
  description: string;
  image: string;
}

export interface ChecklistItem {
  id: string;
  label: string;
  category: string;
  packed: boolean;
}

export interface NoteItem {
  id: string;
  body: string;
  createdAt: string;
}

export interface TripStop {
  id: string;
  cityId: string;
  cityName: string;
  country: string;
  startDate: string;
  endDate: string;
  lodging: string;
  transport: string;
  activities: string[];
  budget: number;
}

export interface Trip {
  id: string;
  name: string;
  description: string;
  coverPhoto: string;
  startDate: string;
  endDate: string;
  status: TripStatus;
  visibility: Visibility;
  destinationCount: number;
  createdAt: string;
  shareSlug: string;
  stops: TripStop[];
  checklist: ChecklistItem[];
  notes: NoteItem[];
}

export interface UserProfile {
  name: string;
  email: string;
  language: string;
  preferredStyle: string;
  avatarInitials: string;
}

export interface CommunityPost {
  id: string;
  tripId: string;
  title: string;
  author: string;
  city: string;
  likes: number;
  comments: number;
  summary: string;
}
