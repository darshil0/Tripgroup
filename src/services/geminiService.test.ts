import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const { mockGetIdToken, mockAuthState } = vi.hoisted(() => {
  const getIdToken = vi.fn<() => Promise<string>>();
  return {
    mockGetIdToken: getIdToken,
    mockAuthState: {
      currentUser: { getIdToken } as { getIdToken: () => Promise<string> } | null,
    },
  };
});

vi.mock('../lib/firebase', () => ({
  auth: mockAuthState,
}));

import {
  getTripRecommendations,
  getSuggestedItinerary,
  getSuggestedPacking,
  getTripSummary,
} from './geminiService';

describe('geminiService API client', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
    mockGetIdToken.mockResolvedValue('test-id-token');
    mockAuthState.currentUser = { getIdToken: mockGetIdToken };
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('fetches trip recommendations with bearer auth header', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        recommendations: [
          {
            destination: 'Lisbon, Portugal',
            description: 'Sunny hills, historic trams, and memorable group dinners.',
            estimatedCost: 750,
            activities: ['Tram 28', 'Pastel de Nata Tasting', 'Alfama Walk'],
          },
        ],
      }),
    } as Response);

    const results = await getTripRecommendations(6, 800, 'walkable and coastal');
    expect(results).toHaveLength(1);
    expect(results[0].destination).toBe('Lisbon, Portugal');
    expect(globalThis.fetch).toHaveBeenCalledWith(
      '/api/ai/recommendations',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: 'Bearer test-id-token',
          'Content-Type': 'application/json',
        }),
      })
    );
  });

  it('fetches itinerary drafts from /api/ai/itinerary', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        items: [
          {
            dayNumber: 1,
            time: '10:00',
            title: 'Old town walking tour',
            location: 'Baixa',
            category: 'activity',
            notes: 'Meet near Praca do Comercio.',
            costEstimate: 25,
          },
        ],
      }),
    } as Response);

    const items = await getSuggestedItinerary({
      destination: 'Lisbon, Portugal',
      days: 2,
      groupSize: 4,
      budgetPerPerson: 800,
    });
    expect(items).toHaveLength(1);
    expect(items[0].category).toBe('activity');
    expect(globalThis.fetch).toHaveBeenCalledWith(
      '/api/ai/itinerary',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: 'Bearer test-id-token',
        }),
      })
    );
  });

  it('rejects before calling fetch when user is signed out', async () => {
    mockAuthState.currentUser = null;
    globalThis.fetch = vi.fn();

    await expect(getTripRecommendations(4, 500, 'beach')).rejects.toThrow(
      'Please sign in to use AI planning features.'
    );
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it('propagates server errors cleanly', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 503,
      json: async () => ({ error: 'AI service is not configured.' }),
    } as Response);

    await expect(getTripRecommendations(4, 500, 'beach')).rejects.toThrow(
      'AI service is not configured.'
    );
  });

  it('fetches packing suggestions from /api/ai/packing with bearer auth', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        items: [{ name: 'Travel adapter', category: 'electronics', quantity: 1 }],
      }),
    } as Response);

    const items = await getSuggestedPacking({
      destination: 'Lisbon, Portugal',
      days: 5,
      weather: 'sunny',
    });
    expect(items).toHaveLength(1);
    expect(items[0].name).toBe('Travel adapter');
    expect(globalThis.fetch).toHaveBeenCalledWith(
      '/api/ai/packing',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: 'Bearer test-id-token',
        }),
      })
    );
  });

  it('fetches trip recap summary from /api/ai/summary with bearer auth', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        summary: {
          headline: 'Almost ready for Lisbon',
          overview: 'Solid plan with two bookings logged.',
          highlights: ['Old town walk'],
          reminders: ['Finish packing list'],
          budgetNote: 'Spend is well under the group target.',
        },
      }),
    } as Response);

    const summary = await getTripSummary({
      tripName: 'Lisbon Escape',
      destination: 'Lisbon, Portugal',
      participantCount: 4,
      budgetPerPerson: 800,
      totalSpent: 400,
      itineraryCount: 3,
      bookingsCount: 2,
      openPolls: 1,
      completedTasks: 2,
      totalTasks: 4,
      packedCount: 5,
      totalPacking: 12,
      itineraryHighlights: ['Day 1: Old town walk'],
    });
    expect(summary.headline).toBe('Almost ready for Lisbon');
    expect(globalThis.fetch).toHaveBeenCalledWith(
      '/api/ai/summary',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: 'Bearer test-id-token',
        }),
      })
    );
  });
});
