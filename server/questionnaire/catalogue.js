// Question catalogue, version 1. A published questionnaire = BASELINE + one industry set.
// Row: [id, text, criticality, applicability?]. Published versions are immutable in the database;
// to change wording, add a new version, never edit an old one.
import { INDUSTRIES } from "./industries.js";

export const CATALOGUE_VERSION = 1;
const WEIGHT = { LOW: 1, MEDIUM: 2, HIGH: 3, CRITICAL: 5 };
const dep = (question_id) => ({ question_id, not_in: ["NA"] }); // applies unless the earlier answer was Not Applicable

export const BASELINE_SECTIONS = [
  { category: "Information Security Governance",
    description: "How your organisation sets, owns and reviews its security rules.",
    questions: [
      ["BAS-001", "Does your organization maintain an approved information security policy?", "HIGH"],
      ["BAS-002", "Are information security responsibilities formally assigned?", "MEDIUM"],
      ["BAS-003", "Are security risks periodically assessed and documented?", "MEDIUM"],
    ] },
  { category: "Privacy and Personal Data Protection",
    description: "How personal data is collected, used and kept.",
    questions: [
      ["BAS-004", "Does your organization maintain a documented privacy or personal data protection policy?", "HIGH"],
      ["BAS-005", "Is personal data collected and processed only for defined business purposes?", "MEDIUM"],
      ["BAS-006", "Are personal data retention and secure deletion procedures documented and implemented?", "MEDIUM"],
    ] },
  { category: "Access Control",
    description: "Who can reach systems and data, and how that is kept in check.",
    questions: [
      ["BAS-007", "Is access to sensitive systems and information restricted according to job responsibilities?", "HIGH"],
      ["BAS-008", "Is multi-factor authentication implemented for privileged and remote access?", "CRITICAL"],
      ["BAS-009", "Are user access permissions periodically reviewed and revoked when no longer required?", "MEDIUM"],
    ] },
  { category: "Encryption and Data Protection",
    description: "How data is protected while it moves and while it is stored.",
    questions: [
      ["BAS-010", "Is sensitive data encrypted in transit using approved protocols?", "CRITICAL"],
      ["BAS-011", "Is sensitive data encrypted at rest where appropriate to its classification and risk?", "HIGH"],
      ["BAS-012", "Are encryption keys managed securely and access restricted?", "HIGH", dep("BAS-011")],
    ] },
  { category: "Incident and Breach Management",
    description: "How you detect, handle and report security incidents.",
    questions: [
      ["BAS-013", "Does your organization maintain a documented incident response plan?", "HIGH"],
      ["BAS-014", "Is there a process for notifying customers of security incidents affecting their information?", "CRITICAL"],
      ["BAS-015", "Are incidents recorded, investigated and followed by corrective actions?", "MEDIUM"],
    ] },
  { category: "Business Continuity",
    description: "How services keep running, and recover, when something goes wrong.",
    questions: [
      ["BAS-016", "Does your organization maintain business continuity and disaster recovery plans?", "HIGH"],
      ["BAS-017", "Are backup restoration and recovery procedures tested periodically?", "MEDIUM"],
    ] },
  { category: "Third-Party Management",
    description: "How you manage the subcontractors and suppliers that touch our data.",
    questions: [
      ["BAS-018", "Are subcontractors and subprocessors evaluated before receiving access to customer data?", "HIGH"],
      ["BAS-019", "Are third parties contractually required to protect information appropriately?", "HIGH", dep("BAS-018")],
    ] },
  { category: "Data Principal Rights and Transfers",
    description: "Supporting people's rights over their data, and moving data across borders safely.",
    questions: [
      ["BAS-020", "Can your organization assist its customers with applicable data access, correction and erasure requests?", "MEDIUM"],
      ["BAS-021", "Are personal data transfers and processing locations documented?", "MEDIUM"],
      ["BAS-022", "Are appropriate safeguards applied when personal data is transferred across jurisdictions?", "HIGH"],
    ] },
];

export const INDUSTRY_SECTIONS = {
  UNIVERSITY: { category: "University-Specific Controls",
    description: "Protecting student, faculty and research information.",
    questions: [
      ["UNI-001", "Are student academic records protected through role-based access controls?", "HIGH"],
      ["UNI-002", "Are examination results, attendance and academic documents protected against unauthorized modification?", "HIGH"],
      ["UNI-003", "Are student and faculty records retained and deleted according to approved schedules?", "MEDIUM"],
      ["UNI-004", "Are learning management systems and student portals regularly assessed for vulnerabilities?", "MEDIUM"],
      ["UNI-005", "Are third-party education platforms restricted to the student information necessary for their services?", "MEDIUM"],
      ["UNI-006", "Are research datasets containing personal information protected and access-controlled?", "HIGH"],
      ["UNI-007", "Are admission and financial-aid records protected against unauthorized disclosure?", "HIGH"],
      ["UNI-008", "Are student information exports and transfers logged or otherwise controlled?", "MEDIUM"],
    ] },
  BANKING_FINANCIAL_SERVICES: { category: "Banking & Financial Services Controls",
    description: "Protecting money movement, payment data and critical financial systems.",
    questions: [
      ["BFS-001", "Are financial transaction systems protected through strong authentication and access controls?", "CRITICAL"],
      ["BFS-002", "Are payment card details handled according to applicable payment-security requirements?", "CRITICAL"],
      ["BFS-003", "Are financial transactions monitored for suspicious activity and potential fraud?", "HIGH"],
      ["BFS-004", "Are privileged activities on critical financial systems logged and reviewed?", "HIGH"],
      ["BFS-005", "Is sensitive customer financial information encrypted during transmission and storage where required?", "CRITICAL"],
      ["BFS-006", "Are critical financial systems subject to periodic vulnerability assessments and security testing?", "HIGH"],
      ["BFS-007", "Are transaction integrity and reconciliation controls implemented?", "HIGH"],
      ["BFS-008", "Are recovery objectives established and tested for critical financial services?", "HIGH"],
    ] },
  HEALTHCARE_PHARMACEUTICALS: { category: "Healthcare & Pharmaceuticals Controls",
    description: "Protecting patient, clinical and research information.",
    questions: [
      ["HCP-001", "Are patient health records restricted to authorized personnel?", "CRITICAL"],
      ["HCP-002", "Is access to sensitive medical information logged and reviewed?", "HIGH"],
      ["HCP-003", "Are clinical and research datasets protected against unauthorized disclosure?", "HIGH"],
      ["HCP-004", "Are patient records exchanged through secure and approved channels?", "CRITICAL"],
      ["HCP-005", "Are medical information retention and deletion practices documented?", "MEDIUM"],
      ["HCP-006", "Are critical healthcare systems supported by business continuity arrangements?", "HIGH"],
      ["HCP-007", "Are third-party diagnostic, laboratory or healthcare technology providers assessed for security and privacy risks?", "HIGH"],
      ["HCP-008", "Are clinical research records protected against unauthorized modification?", "HIGH"],
    ] },
  IT_TECHNOLOGY: { category: "IT & Technology Controls",
    description: "How software and cloud services are built, run and monitored.",
    questions: [
      ["ITT-001", "Does your organization follow a documented secure software development lifecycle?", "HIGH"],
      ["ITT-002", "Are application security tests incorporated into development and release processes?", "HIGH"],
      ["ITT-003", "Are software dependencies and third-party components monitored for vulnerabilities?", "HIGH"],
      ["ITT-004", "Are production credentials and secrets stored and managed securely?", "CRITICAL"],
      ["ITT-005", "Are privileged access and cloud infrastructure permissions reviewed periodically?", "HIGH"],
      ["ITT-006", "Are production systems monitored for security events and suspicious activity?", "HIGH"],
      ["ITT-007", "Are vulnerabilities tracked, prioritized and remediated according to defined targets?", "HIGH"],
      ["ITT-008", "Are customer environments and datasets appropriately isolated where services are shared?", "CRITICAL"],
    ] },
  ECOMMERCE_RETAIL: { category: "E-commerce & Retail Controls",
    description: "Protecting customer accounts, orders and payments.",
    questions: [
      ["ECR-001", "Are customer account and order details protected against unauthorized access?", "HIGH"],
      ["ECR-002", "Are payment processing integrations protected and periodically reviewed?", "CRITICAL"],
      ["ECR-003", "Are marketing permissions and customer communication preferences appropriately managed?", "MEDIUM"],
      ["ECR-004", "Are logistics and delivery partners restricted to information necessary to fulfill orders?", "MEDIUM"],
      ["ECR-005", "Are refunds, payments and order modifications subject to appropriate integrity checks?", "HIGH"],
      ["ECR-006", "Are customer account takeover and fraudulent transaction risks monitored?", "HIGH"],
      ["ECR-007", "Are customer records retained and deleted according to documented schedules?", "MEDIUM"],
      ["ECR-008", "Are APIs connecting storefronts, payment gateways and fulfillment partners authenticated and secured?", "CRITICAL"],
    ] },
};

const GUIDANCE = "Answer Yes if this is fully in place, Partially if it exists but is incomplete, No if it is not in place.";

export const titleOf = (industry) => `${INDUSTRIES[industry].label} Vendor Due Diligence Questionnaire`;

// Flatten into database rows for one industry. Baseline first, then the industry section.
export function buildQuestions(industry) {
  const sections = [
    ...BASELINE_SECTIONS.map((s) => ({ ...s, origin: "BASELINE" })),
    { ...INDUSTRY_SECTIONS[industry], origin: "INDUSTRY" },
  ];
  const out = [];
  let order = 0;
  for (const s of sections) {
    for (const [question_id, question_text, criticality, applicability] of s.questions) {
      order += 10;
      out.push({
        question_id, origin: s.origin, category: s.category, category_description: s.description,
        question_text, guidance: GUIDANCE, required: true, criticality,
        applicability: applicability ?? null,
        scoring_metadata: { weight: WEIGHT[criticality], expected_response: "YES", control_domain: s.category },
        display_order: order,
      });
    }
  }
  return out;
}
