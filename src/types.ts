export enum TripStatus {
  PLANNING = 'planning',
  CONFIRMED = 'confirmed',
  COMPLETED = 'completed',
  CANCELLED = 'cancelled',
}

export enum ParticipantRole {
  ADMIN = 'admin',
  MEMBER = 'member',
}

export enum ParticipantStatus {
  INVITED = 'invited',
  JOINED = 'joined',
  DECLINED = 'declined',
}

export type TaskPriority = 'low' | 'medium' | 'high';
export type ItineraryCategory = 'activity' | 'food' | 'transport' | 'lodging';
export type PollType = 'date' | 'destination' | 'general';
export type ExpenseCategory = 'lodging' | 'transport' | 'food' | 'activity' | 'other';
export type DocumentCategory = 'flight' | 'hotel' | 'excursion' | 'general';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL?: string | null;
  createdAt: number;
}

export interface TripInvite {
  inviteCode: string;
  tripId: string;
  tripName: string;
  destination: string;
  startDate?: string | null;
  endDate?: string | null;
  budget: number;
  groupSize: number;
  participantCount: number;
  status: TripStatus;
  active: boolean;
  createdBy: string;
  createdAt: number;
}

export interface Trip {
  id: string;
  name: string;
  destination: string;
  startDate?: string | null;
  endDate?: string | null;
  budget: number;
  groupSize: number;
  participantCount: number;
  participantIds: string[];
  inviteCode: string;
  lastJoinInviteCode?: string;
  status: TripStatus;
  adminId: string;
  createdAt: any;
  updatedAt: any;
  totalAmountDue?: number;
  paidAmount?: number;
}

export interface Participant {
  id?: string;
  userId: string;
  displayName: string;
  photoURL?: string | null;
  role: ParticipantRole;
  status: ParticipantStatus;
  paid: boolean;
  amountPaid: number;
  insuranceSelected?: boolean;
  joinedAt?: number;
}

export interface Message {
  id: string;
  text: string;
  userId: string;
  userName: string;
  createdAt: number;
}

export interface Task {
  id: string;
  title: string;
  description?: string | null;
  dueDate?: string | null;
  completed: boolean;
  priority: TaskPriority;
  assigneeId?: string | null;
  assigneeName?: string | null;
  createdBy: string;
  createdAt: number;
  updatedAt?: number;
}

export interface TripDocument {
  id: string;
  name: string;
  url: string;
  type: DocumentCategory;
  uploadedById: string;
  createdAt: number;
}

export interface ItineraryItem {
  id: string;
  dayNumber: number;
  time?: string | null;
  title: string;
  location?: string | null;
  category: ItineraryCategory;
  notes?: string | null;
  costEstimate?: number | null;
  createdBy: string;
  createdAt: number;
  updatedAt?: number;
}

export interface PollOption {
  id: string;
  label: string;
}

export interface Poll {
  id: string;
  question: string;
  type: PollType;
  options: PollOption[];
  votes: Record<string, string>;
  closed: boolean;
  createdBy: string;
  createdAt: number;
}

export type ExpenseSplitType = 'equal' | 'exact' | 'percentage';
export type PackingCategory =
  'clothing' | 'toiletries' | 'documents' | 'electronics' | 'gear' | 'other';
export type BookingType = 'flight' | 'hotel' | 'train' | 'car' | 'activity';

export interface Expense {
  id: string;
  title: string;
  amount: number;
  category: ExpenseCategory;
  paidById: string;
  paidByName: string;
  splitWithIds: string[];
  splitType?: ExpenseSplitType;
  splitValues?: Record<string, number> | null;
  date: string;
  notes?: string | null;
  createdBy: string;
  createdAt: number;
  updatedAt?: number;
}

export interface Settlement {
  id: string;
  fromUserId: string;
  fromUserName: string;
  toUserId: string;
  toUserName: string;
  amount: number;
  note?: string | null;
  createdBy: string;
  createdAt: number;
}

export interface PackingItem {
  id: string;
  name: string;
  category: PackingCategory;
  quantity: number;
  packed: boolean;
  assignedToId?: string | null;
  assignedToName?: string | null;
  createdBy: string;
  createdAt: number;
  updatedAt?: number;
}

export interface Booking {
  id: string;
  type: BookingType;
  title: string;
  provider?: string | null;
  confirmationCode?: string | null;
  startDateTime?: string | null;
  endDateTime?: string | null;
  location?: string | null;
  cost?: number | null;
  notes?: string | null;
  createdBy: string;
  createdAt: number;
  updatedAt?: number;
}
