import React from "react";
import { createRoot } from "react-dom/client";
import RegistrationForm from "./RegistrationForm.jsx";
import Questionnaire from "./Questionnaire.jsx";
import "./styles.css";

// "/" is the vendor registration form. Any "/<industry-slug>" is a questionnaire page;
// the server decides whether the slug is a real industry (UNKNOWN_INDUSTRY otherwise).
// Known labels are listed here only for nicer display before the vendor is identified.
const LABELS = {
  university: "University",
  "banking-financial-services": "Banking & Financial Services",
  "healthcare-pharmaceuticals": "Healthcare & Pharmaceuticals",
  "it-technology": "IT & Technology",
  "ecommerce-retail": "E-commerce & Retail",
};
const slug = window.location.pathname.replace(/^\/+|\/+$/g, "").toLowerCase();
const isQuestionnaire = /^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug);
const labelFor = (s) =>
  LABELS[s] ?? s.split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");

createRoot(document.getElementById("root")).render(
  isQuestionnaire ? <Questionnaire slug={slug} label={labelFor(slug)} /> : <RegistrationForm />
);
