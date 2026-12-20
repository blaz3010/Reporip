/*
  info.js - what every category means, in plain words.
  `what` is the one-liner, `how` says exactly how it is counted (matches Backend/helpers.py).
  Edit the numbers here if you change the thresholds at the top of helpers.py.
*/
import {
  Award, Bomb, Bot, Dices, Eraser, Flame, Gauge, Ghost, GitCommitHorizontal, Hourglass,
  MessageSquareText, Moon, PartyPopper, Rocket, Ruler, ScanSearch, Sunrise, Target, Trophy, Users, Zap,
} from "lucide-react";

export const CATEGORY = {
  points: {
    icon: Trophy, title: "Overall points", lowerBetter: false,
    what: "The big scoreboard. Good code practices earn points, bad ones cost points.",
    how: "Every point comes from a named rule (see Score breakdown). Rewards: merged PR, small PR, tests included, green CI, clean review, PR description, linked issue, clear title, reviews given. Penalties: no review, failing CI, merged over objections, oversized PR, missing tests, empty description, vague title, junk commits, rubber-stamp approvals.",
  },
  ship_it: {
    icon: Rocket, title: "Ship It",
    what: "Gets the most pull requests merged.",
    how: "Counts merged PRs you opened. Bots are left out.",
  },
  review_ranger: {
    icon: ScanSearch, title: "Review Ranger",
    what: "Reviews the most teammates' PRs.",
    how: "One count per PR you reviewed. Your own PRs and bot reviews don't count.",
  },
  thoughtful_reviewer: {
    icon: MessageSquareText, title: "Thoughtful Reviewer",
    what: "Leaves the most line-by-line comments on other people's code.",
    how: "Counts inline review comments on PRs you didn't write. Bots are left out.",
  },
  speed_demon: {
    icon: Zap, title: "Speed Demon", lowerBetter: true,
    what: "Gets to a review the fastest after a PR opens.",
    how: "Median hours from PR opened to your first review. Lower wins.",
  },
  commit_machine: {
    icon: GitCommitHorizontal, title: "Commit Machine",
    what: "Packs the most commits into merged PRs.",
    how: "Adds up the commits inside every PR you got merged.",
  },
  small_pr_champion: {
    icon: Ruler, title: "Small PR Champion", lowerBetter: true,
    what: "Keeps changes small so they're easy to review.",
    how: "Average changed lines per PR. Lockfiles and generated files are ignored. Lower wins.",
  },
  fast_lane: {
    icon: Gauge, title: "Fast Lane", lowerBetter: true,
    what: "PRs that go from opened to merged the quickest.",
    how: "Median hours from open to merge across your PRs. Lower wins.",
  },
  clean_code: {
    icon: Eraser, title: "Clean Code", lowerBetter: true,
    what: "Gets the fewest review comments for the amount of code written.",
    how: "Inline comments per 100 changed lines, only on PRs a human reviewed. Lower wins.",
  },
  dynamic_duo: {
    icon: Users, title: "Dynamic Duo",
    what: "The pair who give each other the most feedback.",
    how: "Reviews plus inline comments traded in both directions. Both people must have reviewed the other.",
  },
  night_owl: {
    icon: Moon, title: "Night Owl",
    what: "Merges the most PRs late at night.",
    how: "PRs merged between 10 pm and 5 am IST.",
  },
  early_bird: {
    icon: Sunrise, title: "Early Bird",
    what: "Merges the most PRs first thing in the morning.",
    how: "PRs merged between 5 am and 9 am IST.",
  },
  friday_daredevil: {
    icon: Dices, title: "Friday Daredevil",
    what: "Merges on Friday afternoon, the classic risky deploy slot.",
    how: "PRs merged on a Friday at or after 4 pm IST.",
  },
  tiny_but_mighty: {
    icon: Target, title: "Tiny But Mighty",
    what: "Ships the most very small PRs.",
    how: "PRs with 10 changed lines or fewer (generated files ignored).",
  },
  ghostbuster: {
    icon: Ghost, title: "Ghostbuster",
    what: "Breaks the silence on PRs nobody had looked at.",
    how: "First human reviewer on a PR that waited 24 hours or more for a review.",
  },
  bot_whisperer: {
    icon: Bot, title: "Bot Whisperer",
    what: "Wins the most approvals from review bots.",
    how: "PRs you authored that a bot (Devin, CodeRabbit and similar) approved.",
  },
  streak_keeper: {
    icon: Flame, title: "Streak Keeper",
    what: "Longest run of working days in a row with a merged PR.",
    how: "Consecutive weekdays with at least one merge. Weekends never break a streak.",
  },
};

export const RECORD = {
  lightning_merge: { icon: Zap, what: "Fastest PR from opened to merged." },
  the_fossil: { icon: Hourglass, what: "The PR that stayed open the longest before merging." },
  big_bang: { icon: Bomb, what: "The biggest PR by real changed lines." },
  crowd_favorite: { icon: PartyPopper, what: "The PR reviewed by the most different people." },
  hot_take: { icon: Flame, what: "The PR that drew the most inline comments." },
};

export const FALLBACK_ICON = Award;