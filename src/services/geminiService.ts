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
