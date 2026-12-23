import { auth } from '../lib/firebase';

export interface Recommendation {
  destination: string;
  description: string;
  estimatedCost: number;
  activities: string[];
}

export interface SuggestedItineraryItem {
  dayNumber: number;
  time: string;
  title: string;
  location: string;
  category: 'activity' | 'food' | 'transport' | 'lodging';
  notes: string;
  costEstimate: number;
}

export interface ItineraryRequest {
  destination: string;
  days: number;
  groupSize: number;
  budgetPerPerson: number;
  style?: string;
  startDay?: number;
}

export type SuggestedPackingCategory =
  'clothing' | 'toiletries' | 'documents' | 'electronics' | 'gear' | 'other';

export interface SuggestedPackingItem {
  name: string;
  category: SuggestedPackingCategory;
  quantity: number;
}

export interface PackingRequest {
  destination: string;
  days: number;
  weather?: string;
  style?: string;
  existingItems?: string[];
}

export interface TripSummaryRequest {
  tripName: string;
  destination: string;
  startDate?: string;
  endDate?: string;
  participantCount: number;
  budgetPerPerson: number;
  totalSpent: number;
  itineraryCount: number;
  bookingsCount: number;
  openPolls: number;
  completedTasks: number;
  totalTasks: number;
  packedCount: number;
  totalPacking: number;
  itineraryHighlights: string[];
}

export interface TripSummaryResult {
  headline: string;
  overview: string;
  highlights: string[];
  reminders: string[];
  budgetNote: string;
}

async function fetchJsonWithTimeout<T>(
  url: string,
  body: Record<string, unknown>,
  timeoutMs = 25000
): Promise<T> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Please sign in to use AI planning features.');
  }

  const idToken = await currentUser.getIdToken();
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    const data = (await response.json().catch(() => ({}))) as T & { error?: string };

    if (!response.ok) {
      throw new Error(data?.error || `Request failed with status ${response.status}`);
    }

    return data;
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error('The AI request timed out. Please try again.', { cause: error });
    }
    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function getTripRecommendations(
  groupSize: number,
  budgetPerPerson: number,
  preferences: string
): Promise<Recommendation[]> {
  const data = await fetchJsonWithTimeout<{ recommendations?: Recommendation[] }>(
    '/api/ai/recommendations',
    { groupSize, budgetPerPerson, preferences }
  );
  return Array.isArray(data.recommendations) ? data.recommendations : [];
}

export async function getSuggestedItinerary(
  request: ItineraryRequest
): Promise<SuggestedItineraryItem[]> {
  const data = await fetchJsonWithTimeout<{ items?: SuggestedItineraryItem[] }>(
    '/api/ai/itinerary',
    { ...request },
    35000
  );
  return Array.isArray(data.items) ? data.items : [];
}

export async function getSuggestedPacking(
  request: PackingRequest
): Promise<SuggestedPackingItem[]> {
  const data = await fetchJsonWithTimeout<{ items?: SuggestedPackingItem[] }>(
    '/api/ai/packing',
    { ...request },
    30000
  );
  return Array.isArray(data.items) ? data.items : [];
}

export async function getTripSummary(request: TripSummaryRequest): Promise<TripSummaryResult> {
  const data = await fetchJsonWithTimeout<{ summary?: TripSummaryResult }>(
    '/api/ai/summary',
    { ...request },
    30000
  );
  if (!data.summary) {
    throw new Error('No trip summary returned. Please try again.');
  }
  return data.summary;
}
