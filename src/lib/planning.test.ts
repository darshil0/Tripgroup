import { describe, it, expect } from 'vitest';
import {
  buildExpensesCsv,
  calculateCategoryTotals,
  calculateMemberBalances,
  calculateSuggestedSettlements,
} from './expenses';
import { getTripCountdown } from './countdown';
import { buildTripIcs } from './calendar';
import { buildTripSummaryCsv } from './exportTrip';
import { generateInviteCode, getInitials, sanitizeHttpUrl } from './security';
import {
  ParticipantRole,
  ParticipantStatus,
  TripStatus,
  type Expense,
  type ItineraryItem,
  type Participant,
  type Settlement,
  type Trip,
} from '../types';

const sampleParticipants: Participant[] = [
  {
    userId: 'u1',
    displayName: 'Alex Rivera',
    role: ParticipantRole.ADMIN,
    status: ParticipantStatus.JOINED,
    paid: false,
    amountPaid: 0,
  },
  {
    userId: 'u2',
    displayName: 'Maya Chen',
    role: ParticipantRole.MEMBER,
    status: ParticipantStatus.JOINED,
    paid: false,
    amountPaid: 0,
  },
  {
    userId: 'u3',
    displayName: 'Sam Patel',
    role: ParticipantRole.MEMBER,
    status: ParticipantStatus.JOINED,
    paid: false,
    amountPaid: 0,
  },
];

describe('expense splitting and settlement math', () => {
  it('distributes odd cents accurately and computes minimal settlements', () => {
    const expenses: Expense[] = [
      {
        id: 'e1',
        title: 'Dinner',
        amount: 100,
        category: 'food',
        paidById: 'u1',
        paidByName: 'Alex Rivera',
        splitWithIds: ['u1', 'u2', 'u3'],
        date: '2026-07-01',
        createdBy: 'u1',
        createdAt: 1,
      },
    ];

    const balances = calculateMemberBalances(sampleParticipants, expenses, []);
    const netSum = balances.reduce((acc, b) => acc + b.netBalance, 0);
    expect(Math.abs(netSum)).toBeLessThan(0.001);

    const settlements = calculateSuggestedSettlements(balances);
    expect(settlements).toHaveLength(2);
    expect(settlements.every((s) => s.toUserId === 'u1')).toBe(true);
  });

  it('zeros out balances after recording settlements', () => {
    const expenses: Expense[] = [
      {
        id: 'e1',
        title: 'Cab',
        amount: 60,
        category: 'transport',
        paidById: 'u1',
        paidByName: 'Alex Rivera',
        splitWithIds: ['u1', 'u2'],
        date: '2026-07-01',
        createdBy: 'u1',
        createdAt: 1,
      },
    ];
    const recorded: Settlement[] = [
      {
        id: 's1',
        fromUserId: 'u2',
        fromUserName: 'Maya Chen',
        toUserId: 'u1',
        toUserName: 'Alex Rivera',
        amount: 30,
        createdBy: 'u2',
        createdAt: 2,
      },
    ];

    const balances = calculateMemberBalances(sampleParticipants.slice(0, 2), expenses, recorded);
    expect(calculateSuggestedSettlements(balances)).toHaveLength(0);
  });

  it('handles exact amount splits accurately', () => {
    const expenses: Expense[] = [
      {
        id: 'e-exact',
        title: 'Hotel rooms',
        amount: 250,
        category: 'lodging',
        paidById: 'u1',
        paidByName: 'Alex Rivera',
        splitWithIds: ['u1', 'u2', 'u3'],
        splitType: 'exact',
        splitValues: { u1: 100, u2: 90, u3: 60 },
        date: '2026-07-02',
        createdBy: 'u1',
        createdAt: 1,
      },
    ];

    const balances = calculateMemberBalances(sampleParticipants, expenses, []);
    const byId = Object.fromEntries(balances.map((b) => [b.userId, b]));
    expect(byId.u1.netBalance).toBe(150);
    expect(byId.u2.netBalance).toBe(-90);
    expect(byId.u3.netBalance).toBe(-60);
  });

  it('handles percentage splits with exact penny rounding', () => {
    const expenses: Expense[] = [
      {
        id: 'e-pct',
        title: 'Shared boat',
        amount: 100,
        category: 'activity',
        paidById: 'u2',
        paidByName: 'Maya Chen',
        splitWithIds: ['u1', 'u2', 'u3'],
        splitType: 'percentage',
        splitValues: { u1: 50, u2: 33.33, u3: 16.67 },
        date: '2026-07-03',
        createdBy: 'u2',
        createdAt: 1,
      },
    ];

    const balances = calculateMemberBalances(sampleParticipants, expenses, []);
    const shareSum = balances.reduce((acc, b) => acc + b.totalShare, 0);
    const netSum = balances.reduce((acc, b) => acc + b.netBalance, 0);
    expect(shareSum).toBeCloseTo(100, 2);
    expect(Math.abs(netSum)).toBeLessThan(0.001);
  });

  it('aggregates category totals sorted descending', () => {
    const expenses: Expense[] = [
      {
        id: 'e1',
        title: 'Flight',
        amount: 300,
        category: 'transport',
        paidById: 'u1',
        paidByName: 'Alex Rivera',
        splitWithIds: ['u1'],
        date: '2026-07-01',
        createdBy: 'u1',
        createdAt: 1,
      },
      {
        id: 'e2',
        title: 'Dinner',
        amount: 100,
        category: 'food',
        paidById: 'u1',
        paidByName: 'Alex Rivera',
        splitWithIds: ['u1'],
        date: '2026-07-01',
        createdBy: 'u1',
        createdAt: 2,
      },
    ];

    const totals = calculateCategoryTotals(expenses);
    expect(totals).toHaveLength(2);
    expect(totals[0].category).toBe('transport');
    expect(totals[0].percentage).toBe(75);
    expect(totals[1].category).toBe('food');
    expect(totals[1].percentage).toBe(25);
  });

  it('exports RFC-4180 CSV with formula-injection neutralization', () => {
    const expenses: Expense[] = [
      {
        id: 'e-csv',
        title: '=SUM(A1:A2), "Cafe"',
        amount: 42.5,
        category: 'food',
        paidById: 'u1',
        paidByName: 'Alex Rivera',
        splitWithIds: ['u1', 'u2'],
        splitType: 'equal',
        date: '2026-07-04',
        notes: '+cmd|test',
        createdBy: 'u1',
        createdAt: 1,
      },
    ];

    const csv = buildExpensesCsv(expenses, sampleParticipants);
    expect(csv).toContain('"\'=SUM(A1:A2), ""Cafe"""');
    expect(csv).toContain("'+cmd|test");
  });
});

describe('countdown helper', () => {
  it('handles unscheduled, upcoming, ongoing, and past trips', () => {
    expect(getTripCountdown(null, null, new Date('2026-06-01')).phase).toBe('unscheduled');
    expect(getTripCountdown('2026-06-10', '2026-06-14', new Date('2026-06-01')).label).toBe(
      '9 days to go'
    );
    expect(getTripCountdown('2026-06-01', '2026-06-05', new Date('2026-06-03')).label).toBe(
      'Day 3 in progress'
    );
    expect(getTripCountdown('2026-05-01', '2026-05-04', new Date('2026-05-06')).phase).toBe('past');
  });
});

describe('calendar export helper', () => {
  it('produces valid VCALENDAR with trip and itinerary events', () => {
    const trip: Trip = {
      id: 't1',
      name: 'Lisbon Escape',
      destination: 'Lisbon, Portugal',
      startDate: '2026-07-10',
      endDate: '2026-07-12',
      budget: 800,
      groupSize: 6,
      participantCount: 2,
      participantIds: ['u1', 'u2'],
      inviteCode: 'abc123def456',
      status: TripStatus.PLANNING,
      adminId: 'u1',
      createdAt: 1,
      updatedAt: 1,
    };
    const items: ItineraryItem[] = [
      {
        id: 'i1',
        dayNumber: 1,
        time: '09:30',
        title: 'Breakfast at bakery',
        location: 'Alfama',
        category: 'food',
        createdBy: 'u1',
        createdAt: 1,
      },
    ];

    const ics = buildTripIcs(trip, items);
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('SUMMARY:Lisbon Escape');
    expect(ics).toContain('SUMMARY:Day 1: Breakfast at bakery');
    expect(ics).toContain('END:VCALENDAR');
  });
});

describe('security helpers', () => {
  it('allows only http and https URLs', () => {
    expect(sanitizeHttpUrl('https://example.com/pass.pdf')).toBe('https://example.com/pass.pdf');
    expect(sanitizeHttpUrl('javascript:alert(1)')).toBeNull();
    expect(sanitizeHttpUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
  });

  it('generates alphanumeric invite codes and safe initials', () => {
    const code = generateInviteCode(20);
    expect(code).toMatch(/^[A-Za-z0-9]{20}$/);
    expect(getInitials('Alex Rivera')).toBe('AR');
    expect(getInitials('')).toBe('T');
  });
});

describe('trip summary export helper', () => {
  it('builds unified CSV covering summary, itinerary, bookings, expenses, tasks, packing, and AI recap', () => {
    const trip: Trip = {
      id: 't-export',
      name: 'Lisbon Escape',
      destination: 'Lisbon, Portugal',
      startDate: '2026-07-10',
      endDate: '2026-07-14',
      budget: 900,
      groupSize: 4,
      participantCount: 2,
      participantIds: ['u1', 'u2'],
      inviteCode: 'abc123def456',
      status: TripStatus.PLANNING,
      adminId: 'u1',
      createdAt: 1,
      updatedAt: 1,
    };

    const csv = buildTripSummaryCsv({
      trip,
      participants: sampleParticipants.slice(0, 2),
      itinerary: [
        {
          id: 'i1',
          dayNumber: 1,
          time: '10:00',
          title: 'Alfama Walk',
          location: 'Alfama',
          category: 'activity',
          costEstimate: 20,
          createdBy: 'u1',
          createdAt: 1,
        },
      ],
      bookings: [
        {
          id: 'b1',
          type: 'flight',
          title: 'TP 204 EWR -> LIS',
          provider: 'TAP Air',
          confirmationCode: 'ZX94KL',
          cost: 650,
          createdBy: 'u1',
          createdAt: 1,
        },
      ],
      packing: [
        {
          id: 'p1',
          name: 'Adapter',
          category: 'electronics',
          quantity: 1,
          packed: true,
          createdBy: 'u1',
          createdAt: 1,
        },
      ],
      polls: [
        {
          id: 'poll1',
          question: 'Best dinner night?',
          type: 'date',
          options: [
            { id: 'o1', label: 'Friday' },
            { id: 'o2', label: 'Saturday' },
          ],
          votes: { u1: 'o1' },
          closed: false,
          createdBy: 'u1',
          createdAt: 1,
        },
      ],
      expenses: [
        {
          id: 'e1',
          title: '=Hotel deposit',
          amount: 400,
          category: 'lodging',
          paidById: 'u1',
          paidByName: 'Alex Rivera',
          splitWithIds: ['u1', 'u2'],
          splitType: 'equal',
          date: '2026-07-01',
          createdBy: 'u1',
          createdAt: 1,
        },
      ],
      settlements: [],
      tasks: [
        {
          id: 'task1',
          title: 'Book airport transfer',
          completed: false,
          priority: 'high',
          createdBy: 'u1',
          createdAt: 1,
        },
      ],
      documents: [
        {
          id: 'd1',
          name: 'Flight PDF',
          url: 'https://example.com/flight.pdf',
          type: 'flight',
          uploadedById: 'u1',
          createdAt: 1,
        },
      ],
      aiSummary: {
        headline: 'On track for Lisbon',
        overview: 'Great momentum across bookings and itinerary.',
        highlights: ['Alfama Walk'],
        reminders: ['Book airport transfer'],
        budgetNote: 'Spending is comfortably under target.',
      },
    });

    expect(csv).toContain('Trip Summary,Lisbon Escape');
    expect(csv).toContain('AI Recap,On track for Lisbon');
    expect(csv).toContain('Itinerary,Alfama Walk');
    expect(csv).toContain('Conf: ZX94KL');
    expect(csv).toContain("Expense,'=Hotel deposit");
    expect(csv).toContain('Packing,Adapter');
    expect(csv).toContain('Task,Book airport transfer');
    expect(csv).toContain('Poll,Best dinner night?');
    expect(csv).toContain('Document,Flight PDF');
    expect(csv).toContain('Settlement (Suggested)');
  });
});
