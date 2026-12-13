-- @rollback safe: existing assignments keep their original submission form constraint.
ALTER TABLE "Assignment" ADD COLUMN interactive boolean NOT NULL DEFAULT false;
ALTER TABLE "Assignment" DROP CONSTRAINT "assignment_forms",
  ADD CONSTRAINT "assignment_forms" CHECK (
    status = 'DRAFT' OR interactive OR cardinality("allowedForms") >= 1
  );
ALTER TABLE "AssignmentRelease" DROP CONSTRAINT "AssignmentRelease_allowedForms_check",
  ADD CONSTRAINT "AssignmentRelease_allowedForms_check" CHECK (
    quiz <> 'null' OR cardinality("allowedForms") > 0
  );
