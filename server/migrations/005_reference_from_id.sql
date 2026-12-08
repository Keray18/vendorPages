-- 005: registration references now come from the row id (REG-2026-0005 for id 5), not vendor_reg_seq.
-- Run once in pgAdmin on the "vendor" database. Safe to run more than once.

-- 1. Move the id counter past every number the old counter handed out (0101, 0102, ...),
--    so a new id can never produce a reference that already exists.
--    On an empty table (fresh database) the counter is left to start at 1.
SELECT setval(pg_get_serial_sequence('vendor_registration_submissions', 'id'), greatest(n, 1), n > 0)
  FROM (SELECT greatest(
    (SELECT coalesce(max(id), 0) FROM vendor_registration_submissions),
    (SELECT coalesce(max(substring(registration_reference from '\d+$')::int), 0)
       FROM vendor_registration_submissions WHERE registration_reference ~ '^REG-\d{4}-\d+$')) AS n) m;

-- 2. Fix the duplicate: Dakshin (id 4) was given REG-2026-0102, which belongs to ShopKart.
--    Give Dakshin the reference built from its own id: REG-2026-0004.
UPDATE questionnaire_submissions
   SET vendor_reference = 'REG-2026-0004'
 WHERE vendor_reference = 'REG-2026-0102'
   AND created_at >= (SELECT submission_time FROM vendor_registration_submissions WHERE id = 4);

UPDATE vendor_registration_submissions
   SET registration_reference = 'REG-2026-0004'
 WHERE id = 4 AND registration_reference = 'REG-2026-0102';

-- 3. Check: every reference should now appear on only one submitted row.
SELECT registration_reference, count(*) FROM vendor_registration_submissions
 WHERE status <> 'draft' GROUP BY 1 HAVING count(*) > 1;
