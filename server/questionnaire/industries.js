// Stable industry identifiers. `label` is the value the registration form stores in vendor_registration_submissions.industry.
export const INDUSTRIES = {
  UNIVERSITY: { label: "University" },
  BANKING_FINANCIAL_SERVICES: { label: "Banking & Financial Services" },
  HEALTHCARE_PHARMACEUTICALS: { label: "Healthcare & Pharmaceuticals" },
  IT_TECHNOLOGY: { label: "IT & Technology" },
  ECOMMERCE_RETAIL: { label: "E-commerce & Retail" },
};

export const INDUSTRY_IDS = Object.keys(INDUSTRIES);

// registration label -> identifier (undefined when missing or unknown)
export const industryFromLabel = (label) =>
  INDUSTRY_IDS.find((id) => INDUSTRIES[id].label === (typeof label === "string" ? label.trim() : label));

// URL slug per industry: /university, /banking-financial-services, /healthcare-pharmaceuticals, /it-technology, /ecommerce-retail
export const slugOf = (id) => id.toLowerCase().replace(/_/g, "-");
export const industryFromSlug = (slug) => INDUSTRY_IDS.find((id) => slugOf(id) === slug);
