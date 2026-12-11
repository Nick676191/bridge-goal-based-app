// The shapes of the data in the app. These mirror the database tables
// (supabase/migrations), translated by api.ts. In Python terms, each `type`
// here is like a dataclass.

// A category is any short name. The built-in list below covers most goals;
// people can also create their own when posting (see the Post screen).
export type Category = string;

export const CATEGORIES: Category[] = [
  'Running',
  'Weightlifting',
  'Calisthenics',
  'Hybrid',
  'Triathlon',
  'Cycling',
  'Swimming',
  'Sport', // any team or racquet sport: soccer, tennis, golf, and so on
  'Climbing',
  'Mobility',
];

export const CATEGORY_MAX = 24; // characters, for categories people create
export const MAX_CATEGORIES_PER_GOAL = 3; // a post can sit in up to 3 categories

export type User = {
  username: string;
  name: string;
  bio: string;
  avatarUri?: string; // profile photo; initials are shown when missing
  following: string[]; // usernames this user follows
};

export type GoalStatus = 'active' | 'achieved' | 'dropped';

// A photo or video attached to a goal post to help explain the plan.
// `uri` points at the file on the phone for now; in milestone 2 it becomes a
// link to the file in cloud storage.
export type Media = {
  kind: 'photo' | 'video';
  uri: string;
  width: number;
  height: number;
  durationSec?: number; // videos only
};

// Limits per post. Kept here so the composer and the database agree.
export const MAX_PHOTOS = 4;
export const MAX_VIDEO_SECONDS = 60;
export const REPLY_MAX = 300; // characters, for tips, updates and replies

export type Goal = {
  id: string;
  author: string; // username
  subject: string; // the goal itself, max 40 characters
  body: string; // the plan to start, max 500 characters
  categories: Category[]; // 1 to 3; the first is the main one
  status: GoalStatus;
  createdAt: number; // milliseconds since 1970, like Python's time.time() * 1000
  committed: string[]; // usernames who pressed Commit
  encouraged: string[]; // usernames who pressed Encourage
  media?: Media[]; // up to 4 photos and 1 video, optional
};

// A reply in a goal's Tips thread. Anyone can post one.
export type Tip = {
  id: string;
  goalId: string;
  author: string;
  text: string;
  createdAt: number;
  encouraged: string[]; // usernames who pressed the star on this tip
};

// A post in a goal's Updates thread. Only the goal's author and committed
// users can post one. `setback` marks the update with the amber tag.
export type Update = {
  id: string;
  goalId: string;
  author: string;
  text: string;
  setback: boolean;
  createdAt: number;
  encouraged: string[]; // usernames who pressed the star on this update
};

// A reply to a tip or an update, shown indented underneath it. Anyone can
// reply. Replying to a reply attaches to the same tip or update, so threads
// stay one level deep and easy to read on a phone.
export type Reply = {
  id: string;
  parentId: string; // the tip or update it belongs to
  author: string;
  text: string;
  createdAt: number;
  encouraged: string[];
};

export type NotificationKind =
  | 'encourage'
  | 'commit'
  | 'tip'
  | 'update'
  | 'reply' // someone replied to your tip or update
  | 'reminder'
  | 'follow'
  | 'achieved'
  | 'share'
  | 'reaction' // someone reacted to your message
  | 'group_added' // someone added you to a group
  | 'group_message'; // new messages in a group you're in

export type AppNotification = {
  id: string;
  kind: NotificationKind;
  to: string; // who receives it
  actor?: string; // who did it (missing for reminders)
  goalId?: string;
  message?: string; // optional note sent along with a shared goal
  conversationId?: string; // for message notifications: which chat
  detail?: string; // for reactions: the emoji
  createdAt: number;
  read: boolean;
};

// Direct messages. Every chat is a conversation: two people for a
// one-on-one chat, three or more for a group. A message is plain text, a
// shared goal, or both (a shared goal with a note).
export const MESSAGE_MAX = 1000; // characters
export const GROUP_NAME_MAX = 50;
export const GROUP_MAX = 32; // people in a group, you included

export type Conversation = {
  id: string;
  isGroup: boolean;
  name?: string; // groups can have a name
  members: string[]; // usernames, you included
  lastRead: Record<string, number>; // username -> when they last opened it
  createdAt: number;
};

// One person's emoji reaction to one message. Each person can have one
// reaction per message; picking another replaces it.
export type Reaction = { user: string; emoji: string };

export type Message = {
  id: string;
  conversationId: string;
  from: string; // username of the sender
  text?: string;
  goalId?: string; // set when the message shares a goal
  createdAt: number;
  reactions: Reaction[];
};
