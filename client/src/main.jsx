import React from "react";
import { createRoot } from "react-dom/client";
import RegistrationForm from "./RegistrationForm.jsx";
import Questionnaire from "./Questionnaire.jsx";
import "./styles.css";

// "/" is the vendor registration form. Each industry has its own questionnaire page.
const PAGES = {
  university: "University",
  "banking-financial-services": "Banking & Financial Services",
  "healthcare-pharmaceuticals": "Healthcare & Pharmaceuticals",
  "it-technology": "IT & Technology",
  "ecommerce-retail": "E-commerce & Retail",
};
const slug = window.location.pathname.replace(/^\/+|\/+$/g, "").toLowerCase();

createRoot(document.getElementById("root")).render(
  slug in PAGES ? <Questionnaire slug={slug} label={PAGES[slug]} /> : <RegistrationForm />
);
