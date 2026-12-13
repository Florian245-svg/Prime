// Liste des pages de l'application.
import home from "./pages/home.js";
import tasks from "./pages/tasks.js";
import goals, { goalDetail } from "./pages/goals.js";
import learn, { quiz } from "./pages/learn.js";
import settings from "./pages/settings.js";

export const views = {
  accueil: { ...home, title: "Accueil" },
  taches: { ...tasks, title: "Tâches" },
  objectifs: { ...goals, title: "Objectifs" },
  objectif: { ...goalDetail, title: "Objectif", tab: "objectifs" },
  apprendre: { ...learn, title: "Apprendre" },
  exo: { ...quiz, title: "Exercice", tab: "apprendre" },
  reglages: { ...settings, title: "Réglages", tab: "accueil" }
};
