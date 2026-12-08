-- Test data: 19 fictional vendors at every stage of the lifecycle (migration 007 must be applied first).
--   draft -> pending -> being_assessed -> active | suspended | termination_in_progress | terminated
-- Run in pgAdmin on the "vendor" database. Vendors whose email already exists are skipped, so it can be re-run.
-- WARNING: questionnaire rows are append-only. Once committed, the sample questionnaires cannot be deleted.
-- For a dry run, change COMMIT to ROLLBACK at the end.

BEGIN;

-- 1. The vendors. final_status = the stage they end in; profile = how they answer the questionnaire.
CREATE TEMP TABLE sample_vendors (
  seq int, email text, name text, trade text, industry text, address text, country text,
  contact text, phone text, pan text, gstin text, cin text, website text, services text,
  relation text, categories text, locations text, evidence text, final_status text, profile text
) ON COMMIT DROP;

INSERT INTO sample_vendors VALUES
-- draft: registration not submitted, no reference yet
( 1,'compliance@northfield.example','Northfield Learning Systems Pvt Ltd','Northfield LMS','University',NULL,'India','Ananya Rao',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'draft','none'),
( 2,'ops@greenleafpharma.example','Greenleaf Pharma Logistics Pvt Ltd','Greenleaf','Healthcare & Pharmaceuticals','Plot 9, MIDC, Thane, Maharashtra 400604','India','Sanjay Kulkarni','+91 22 4100 0002','AAQCG1188J',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'draft','none'),
( 3,'hello@urbancart.example','Urbancart Retail Pvt Ltd',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'draft','none'),
-- pending: registration submitted, questionnaire not yet answered
( 4,'security@stackwise.example','Stackwise Cloud Services Pvt Ltd','Stackwise','IT & Technology','Sector 62, Noida, Uttar Pradesh 201309','India','Karan Malhotra','+91 120 400 4004','AAECS3456M','09AAECS3456M1Z2','U72900UP2015PTC100004','https://stackwise.example','Managed cloud hosting and IT support','store, access','Employee names, work emails, system logs','India; Germany','SOC 2 Type II report SW-2025','pending','none'),
( 5,'privacy@scholarlytools.example','Scholarly Tools Ltd','Scholarly','University','22 King Street, London EC2V 8EH','United Kingdom','Oliver Bennett','+44 20 7946 0005',NULL,NULL,NULL,'https://scholarlytools.example','Plagiarism checking for coursework','receive, process','Student names, submitted assignments','United Kingdom; Ireland','ISO 27001 certificate ST-2024','pending','none'),
( 6,'dpo@paywise.example','Paywise Fintech Pvt Ltd','Paywise','Banking & Financial Services','80 Feet Road, Koramangala, Bengaluru 560034','India','Divya Menon','+91 80 4100 0006','AABCP2201K','29AABCP2201K1Z7','U65100KA2019PTC100006','https://paywise.example','UPI collections and payouts','receive, process','Customer names, UPI IDs, transaction amounts','India','PCI DSS AOC 2025','pending','none'),
-- being_assessed: questionnaire submitted, waiting for IT
( 7,'dpo@ledgerline.example','Ledgerline Payments Pvt Ltd','Ledgerline','Banking & Financial Services','Plot 12, BKC, Bandra East, Mumbai 400051','India','Rohan Mehta','+91 22 4000 2002','AACCL5678K','27AACCL5678K1Z3','U67190MH2014PTC100002','https://ledgerline.example','Payment gateway and reconciliation','receive, store, process','Bank account numbers, transaction history, KYC documents','India','PCI DSS AOC 2025; SOC 2 Type II','being_assessed','strong'),
( 8,'security@codeforge.example','Codeforge Software Pvt Ltd','Codeforge','IT & Technology','Hinjewadi Phase 1, Pune 411057','India','Aditya Joshi','+91 20 4100 0008','AAKCC4410D','27AAKCC4410D1Z9','U72200MH2012PTC100008','https://codeforge.example','Custom software development and support','access, process','Customer user data in test environments','India','ISO 27001 certificate CF-2025','being_assessed','strong'),
( 9,'privacy@carepoint.example','CarePoint Health Analytics Pvt Ltd','CarePoint','Healthcare & Pharmaceuticals','7 Jubilee Hills Road, Hyderabad 500033','India','Meera Iyer','+91 40 4000 3003','AADCC9012L','36AADCC9012L1Z8','U85110TG2018PTC100003','https://carepoint.example','Patient record analytics','access, process','Patient names, diagnoses, prescriptions','India; Singapore','ISO 27701 certificate CP-07','being_assessed','weak'),
(10,'grievance@bazaarly.example','Bazaarly Retail Tech Pvt Ltd','Bazaarly','E-commerce & Retail','21 MG Road, Pune 411001','India','Priya Nair','+91 20 4000 5005','AAFCB7890N','27AAFCB7890N1Z6','U52390MH2019PTC100005','https://bazaarly.example','Order fulfilment and support platform','receive, process','Customer names, delivery addresses, phone numbers','India','ISO 27001 certificate BZ-2024','being_assessed','na'),
(11,'it@campusly.example','Campusly EdTech Pvt Ltd','Campusly','University','45 Anna Salai, Chennai 600002','India','Lakshmi Raman','+91 44 4100 0011','AALCC3300E','33AALCC3300E1Z4','U80900TN2020PTC100011','https://campusly.example','Student admission portal','receive, store, process','Applicant names, marksheets, ID documents','India','SOC 2 Type I report','being_assessed','mixed'),
-- active
(12,'it@brightpath.example','Brightpath Education Services Pvt Ltd','Brightpath','University','3 CG Road, Ahmedabad 380009','India','Vikram Shah','+91 79 4000 6006','AAGCB2468P','24AAGCB2468P1Z4','U80903GJ2017PTC100006','https://brightpath.example','Online exam proctoring','receive, process','Student names, webcam recordings, results','India','ISO 27001 certificate BP-2025','active','strong'),
(13,'vendor-risk@trustbankcore.example','Trustbank Core Systems Pvt Ltd','Trustbank Core','Banking & Financial Services','12 Rajaji Salai, Chennai 600001','India','Suresh Babu','+91 44 4100 0013','AAMCT5521F','33AAMCT5521F1Z1','U67120TN2011PTC100013','https://trustbankcore.example','Core banking software maintenance','access','Account records during support sessions','India','SOC 2 Type II report TB-2025','active','mixed'),
(14,'dpo@datahaven.example','Datahaven GmbH','Datahaven','IT & Technology','Friedrichstrasse 100, 10117 Berlin','Germany','Lena Fischer','+49 30 4000 0014',NULL,NULL,NULL,'https://datahaven.example','Encrypted backup storage','store','Encrypted backup archives','Germany; Netherlands','ISO 27001 and C5 attestation','active','strong'),
-- suspended
(15,'risk@finvault.example','Finvault Credit Solutions Pvt Ltd','Finvault','Banking & Financial Services','18 Connaught Place, New Delhi 110001','India','Neha Kapoor','+91 11 4000 7007','AAHCF1357Q','07AAHCF1357Q1Z9','U65999DL2013PTC100007','https://finvault.example','Credit scoring and loan processing','receive, store, process','PAN, income details, credit history','India','None provided','suspended','critical_fail'),
(16,'support@shopnest.example','Shopnest Marketplace Pvt Ltd','Shopnest','E-commerce & Retail','DLF Cyber City, Gurugram 122002','India','Rahul Verma','+91 124 400 0016','AANCS6612G','06AANCS6612G1Z5','U52100HR2018PTC100016','https://shopnest.example','Marketplace seller onboarding','receive, store','Seller names, bank details, customer orders','India','None provided','suspended','weak'),
-- termination in progress
(17,'dpo@medisync.example','Medisync Diagnostics Pvt Ltd','Medisync','Healthcare & Pharmaceuticals','MG Road, Kochi, Kerala 682016','India','Arjun Pillai','+91 484 400 8008','AAJCM8642R','32AAJCM8642R1Z1','U85195KL2016PTC100008','https://medisync.example','Lab test reporting','receive, store','Patient names, lab results','India','NABL accreditation certificate','termination_in_progress','weak'),
-- terminated
(18,'compliance@pharmalink.example','Pharmalink Research Pvt Ltd','Pharmalink','Healthcare & Pharmaceuticals','SG Highway, Ahmedabad 380054','India','Kavita Desai','+91 79 4100 0018','AAPCP7723H','24AAPCP7723H1Z3','U24230GJ2010PTC100018','https://pharmalink.example','Clinical trial data management','store, process','Trial participant records','India; United States','GCP audit report 2024','terminated','mixed'),
(19,'legal@cloudnest.example','Cloudnest Hosting Pte Ltd','Cloudnest','IT & Technology','1 Raffles Place, Singapore 048616','Singapore','Lim Wei Ling','+65 6100 9009',NULL,NULL,NULL,'https://cloudnest.example','Server hosting','store','Server backups, access logs','Singapore','None provided','terminated','strong');

-- 2. Answer profiles. Questions not listed are answered YES. IDs from other industries are ignored.
CREATE TEMP TABLE sample_answers (profile text, question_id text, response text, explanation text) ON COMMIT DROP;
INSERT INTO sample_answers VALUES
('strong','BAS-017','PARTIAL','Restore tests are yearly; quarterly testing starts in 2027.'),
('mixed','BAS-003','PARTIAL','Risk assessments cover core systems only.'),
('mixed','BAS-021','PARTIAL','Transfer register exists but is not complete.'),
('mixed','UNI-004','PARTIAL','Portal is scanned yearly, not after each release.'),
('mixed','UNI-008','PARTIAL','Exports are logged for admins only.'),
('mixed','BFS-008','PARTIAL','Recovery targets defined but not tested this year.'),
('mixed','ITT-007','PARTIAL','Critical issues have targets; others do not.'),
('mixed','HCP-005','PARTIAL','Retention schedule is still in draft.'),
('mixed','ECR-007','PARTIAL','Deletion is manual and done quarterly.'),
('weak','BAS-003','NO','No formal risk assessment has been done.'),
('weak','BAS-006','NO','No retention or deletion procedure exists.'),
('weak','BAS-008','NO','MFA is only on the VPN; admin consoles are not covered yet.'),
('weak','BAS-009','PARTIAL','Access is reviewed only when staff leave.'),
('weak','BAS-014','PARTIAL','There is no written customer notification timeline yet.'),
('weak','BAS-017','NO','Backups have never been test-restored.'),
('weak','BAS-018','PARTIAL','Only large subprocessors are reviewed.'),
('weak','HCP-001','PARTIAL','Shared login still used at two partner clinics.'),
('weak','HCP-002','NO','Access to medical records is not logged.'),
('weak','HCP-004','NO','Some reports are still sent by plain email.'),
('weak','HCP-007','NO','Lab partners are not assessed.'),
('weak','ECR-002','PARTIAL','Payment integration was last reviewed in 2023.'),
('weak','ECR-006','NO','No account takeover monitoring is in place.'),
('na','BAS-011','NA','No data is stored at rest.'),
('na','BAS-018','NA','No subprocessors are used.'),
('na','BAS-022','NA','All data stays in India.'),
('na','ECR-003','NA','No marketing communications are sent.'),
('critical_fail','BAS-008','NO','No multi-factor authentication anywhere yet.'),
('critical_fail','BAS-010','PARTIAL','Internal services still use plain HTTP.'),
('critical_fail','BAS-014','NO','No customer breach notification process exists.'),
('critical_fail','BFS-002','NO','Card data is stored unencrypted in a legacy database.'),
('critical_fail','BFS-003','NO','No fraud monitoring is in place.'),
('critical_fail','BFS-004','NO','Privileged activity is not logged.'),
('critical_fail','BFS-005','PARTIAL','Encryption at rest is missing on backup servers.');

-- 3. Registrations, as the form stores them: drafts keep a private DRAFT- key,
--    submitted ones get REG-<year>-<id> and start as 'pending'.
INSERT INTO vendor_registration_submissions
  (id, registration_reference, legal_company_name, business_email, status,
   trade_name, industry, registered_address, country, contact_person, business_phone,
   pan, gstin, cin, website, services_provided, data_relationship,
   data_categories, processing_locations, evidence_references)
SELECT id,
       CASE WHEN final_status = 'draft' THEN 'DRAFT-' || gen_random_uuid()
            ELSE 'REG-' || to_char(now(), 'YYYY') || '-' || lpad(id::text, 4, '0') END,
       name, email, CASE WHEN final_status = 'draft' THEN 'draft' ELSE 'pending' END,
       trade, industry, address, country, contact, phone, pan, gstin, cin, website, services,
       relation, categories, locations, evidence
FROM (
  SELECT nextval(pg_get_serial_sequence('vendor_registration_submissions', 'id')) AS id, v.*
  FROM sample_vendors v
  WHERE NOT EXISTS (SELECT 1 FROM vendor_registration_submissions x WHERE x.business_email = v.email)
) s;

-- 4. Questionnaires for every vendor past 'pending'. The trigger from migration 007
--    moves each of these registrations from pending to being_assessed.
INSERT INTO questionnaire_submissions
  (vendor_reference, questionnaire_id, questionnaire_version, submission_status, submitted_at)
SELECT r.registration_reference, d.questionnaire_id, d.version, 'submitted', now()
FROM sample_vendors v
JOIN vendor_registration_submissions r ON r.business_email = v.email AND r.status = 'pending'
JOIN LATERAL (
  SELECT questionnaire_id, version FROM questionnaire_definitions d
  WHERE d.status = 'published'
    AND d.industry = CASE r.industry
          WHEN 'University'                   THEN 'UNIVERSITY'
          WHEN 'Banking & Financial Services' THEN 'BANKING_FINANCIAL_SERVICES'
          WHEN 'Healthcare & Pharmaceuticals' THEN 'HEALTHCARE_PHARMACEUTICALS'
          WHEN 'IT & Technology'              THEN 'IT_TECHNOLOGY'
          WHEN 'E-commerce & Retail'          THEN 'ECOMMERCE_RETAIL' END
  ORDER BY version DESC LIMIT 1
) d ON true
WHERE v.final_status NOT IN ('draft', 'pending')
  AND NOT EXISTS (SELECT 1 FROM questionnaire_submissions s
                  WHERE s.vendor_reference = r.registration_reference AND s.submission_status = 'submitted');

-- 5. Answers. Default YES; profile overrides; a question is skipped when the one it depends on was answered NA.
INSERT INTO questionnaire_answers (submission_id, questionnaire_id, question_id, response, explanation)
SELECT s.submission_id, s.questionnaire_id, q.question_id, coalesce(o.response, 'YES'), o.explanation
FROM sample_vendors v
JOIN vendor_registration_submissions r ON r.business_email = v.email AND r.status <> 'draft'
JOIN questionnaire_submissions s ON s.vendor_reference = r.registration_reference AND s.submission_status = 'submitted'
JOIN questionnaire_questions q ON q.questionnaire_id = s.questionnaire_id
LEFT JOIN sample_answers o ON o.profile = v.profile AND o.question_id = q.question_id
WHERE NOT EXISTS (SELECT 1 FROM questionnaire_answers a WHERE a.submission_id = s.submission_id)
  AND NOT EXISTS (SELECT 1 FROM sample_answers d
                  WHERE d.profile = v.profile AND d.response = 'NA'
                    AND d.question_id = q.applicability->>'question_id');

-- 6. IT's decision: move assessed vendors on to their final stage.
UPDATE vendor_registration_submissions r
   SET status = v.final_status
  FROM sample_vendors v
 WHERE r.business_email = v.email AND r.status = 'being_assessed'
   AND v.final_status IN ('active', 'suspended', 'termination_in_progress', 'terminated');

COMMIT;

-- 7. Check: one row per sample vendor.
SELECT r.registration_reference, r.legal_company_name, r.industry, r.status,
       q.answer_count, q.submitted_at
FROM vendor_registration_submissions r
LEFT JOIN vendor_questionnaire_submissions q ON q.vendor_reference = r.registration_reference
WHERE r.business_email LIKE '%.example'
ORDER BY r.id;
