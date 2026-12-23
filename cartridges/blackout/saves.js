// The Blackout's saves (out of saves.js in v23.2): what is in one. The keys and the format are those of v21.0.
import { savedCampaignState, MISSIONS, CHAPTERS, chapterOf } from './campaign.js';

export const BLACKOUT_SAVES = {
  first: true,   // the one game there was before v23.3
  prefix: 'pm.campaign.v21.', backup: 'pm.campaign.bak.',
  read(seed, saved) {
    const id = saved && saved.mission === 'trace-feeder' ? 'meet-harold' : saved && saved.mission;
    const known = typeof id === 'string' && !!MISSIONS[id], ch = known ? chapterOf(id) : 0;
    return {
      ok: !!saved && savedCampaignState(seed, saved) === 'ok', mission: typeof id === 'string' ? id : null, title: known ? MISSIONS[id].title : null,
      chapter: ch, chapterName: CHAPTERS[ch] || null, done: Array.isArray(saved && saved.done) ? saved.done.length : 0
    };
  },
  where: info => info.title ? `CHAPTER ${info.chapter} · ${info.title}` : '',   // "CHAPTER 3 · LESSON 3.1 · ADDRESS"
  named: info => `(mission "${info.mission || '?'}")`
};
