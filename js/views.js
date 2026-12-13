// Registre des pages : #/nom/paramètre → views[nom].render([paramètre])
import { homeView } from "./pages/home.js";
import { habitsView, habitDetailView } from "./pages/habits.js";
import { goalsView, goalDetailView } from "./pages/goals.js";
import { knowledgeView, knowledgeSubView } from "./pages/knowledge.js";
import { profileView } from "./pages/profile.js";
import { focusView } from "./pages/focus.js";
import { journalView } from "./pages/journal.js";
import { statsView, bilanView, bilansView } from "./pages/stats.js";
import { sauvegardeView } from "./pages/backup.js";

export const views = {
  accueil: homeView,
  objectifs: goalsView,
  objectif: goalDetailView,
  habitudes: habitsView,
  habitude: habitDetailView,
  knowledge: { ...knowledgeSubView, title: "Knowledge", tab: "knowledge" },
  profil: profileView,
  focus: focusView,
  journal: journalView,
  stats: statsView,
  bilan: bilanView,
  bilans: bilansView,
  sauvegarde: sauvegardeView
};
