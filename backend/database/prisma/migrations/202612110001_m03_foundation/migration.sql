-- CreateEnum
CREATE TYPE "MembershipRequestKind" AS ENUM ('PAUSE', 'RETURN', 'WITHDRAW');

-- CreateEnum
CREATE TYPE "MembershipRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN', 'CANCELLED');

-- CreateEnum
CREATE TYPE "RecurrenceStatus" AS ENUM ('ACTIVE', 'ENDED');

-- CreateEnum
CREATE TYPE "LessonKind" AS ENUM ('REGULAR', 'MAKEUP', 'EXTRA');

-- CreateEnum
CREATE TYPE "LessonStatus" AS ENUM ('DRAFT', 'SCHEDULED', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "LessonRevisionKind" AS ENUM ('CREATED', 'PUBLISHED', 'RESCHEDULED', 'EDITED', 'CANCELLED', 'RESTORED', 'COMPLETED', 'REOPENED', 'CORRECTED');

-- CreateEnum
CREATE TYPE "LessonChangeScope" AS ENUM ('THIS', 'THIS_AND_FOLLOWING', 'ALL_FUTURE', 'BULK');

-- CreateEnum
CREATE TYPE "LessonJoinOutcome" AS ENUM ('REDIRECTED', 'DENIED_WINDOW', 'DENIED_STATUS', 'NO_LINK');

-- CreateEnum
CREATE TYPE "ReminderKind" AS ENUM ('STUDENT_24H_WEB', 'STUDENT_24H_EMAIL', 'STUDENT_15M_WEB', 'TEACHER_LINK_MISSING', 'TEACHER_LOCATION_MISSING', 'TEACHER_ATTENDANCE_30M', 'TEACHER_ATTENDANCE_24H');

-- CreateEnum
CREATE TYPE "RosterIneligibleReason" AS ENUM ('PAUSED_AT_START', 'JOINED_AFTER_START', 'LEFT_BEFORE_START');

-- CreateEnum
CREATE TYPE "AttendanceStatus" AS ENUM ('PRESENT', 'LATE', 'EXCUSED_ABSENCE', 'UNEXCUSED_ABSENCE');

-- CreateEnum
CREATE TYPE "AttendanceRevisionKind" AS ENUM ('CREATED', 'CORRECTED', 'VOIDED', 'HISTORY_ADJUSTED');

-- CreateEnum
CREATE TYPE "AbsenceStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN', 'CANCELLED');

-- CreateEnum
CREATE TYPE "AbsenceSource" AS ENUM ('STUDENT', 'TEACHER_ON_BEHALF');

-- CreateEnum
CREATE TYPE "AbsenceRevisionKind" AS ENUM ('SUBMITTED', 'EDITED', 'APPROVED', 'REJECTED', 'WITHDRAWN', 'CANCELLED', 'RESCHEDULED', 'DECISION_CHANGED');

-- CreateEnum
CREATE TYPE "DisputeStatus" AS ENUM ('OPEN', 'RESOLVED_CHANGED', 'RESOLVED_UNCHANGED', 'WITHDRAWN');

-- AlterTable
ALTER TABLE "Classroom" ADD COLUMN     "lateThresholdMinutes" INTEGER,
ADD COLUMN     "nextLessonSeq" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "Membership" ADD COLUMN     "expectedReturnAt" DATE,
ADD COLUMN     "lastPauseReminderAt" TIMESTAMPTZ,
ADD COLUMN     "pausedSince" TIMESTAMPTZ;

-- AlterTable
ALTER TABLE "MembershipChange" ADD COLUMN     "correctsId" TEXT,
ADD COLUMN     "voidReason" VARCHAR(1000),
ADD COLUMN     "voidedAt" TIMESTAMPTZ;

-- CreateTable
CREATE TABLE "MembershipRequest" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "membershipId" TEXT NOT NULL,
    "kind" "MembershipRequestKind" NOT NULL,
    "status" "MembershipRequestStatus" NOT NULL DEFAULT 'PENDING',
    "requestedStart" DATE,
    "expectedReturn" DATE,
    "reason" VARCHAR(1000),
    "reviewReason" VARCHAR(1000),
    "requestedById" TEXT NOT NULL,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMPTZ,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "MembershipRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StudentNote" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "classId" TEXT,
    "body" VARCHAR(5000) NOT NULL,
    "updatedById" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "StudentNote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StudentTag" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "label" VARCHAR(30) NOT NULL,
    "normalizedLabel" VARCHAR(30) NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StudentTag_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StudentTagLink" (
    "workspaceId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "tagId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StudentTagLink_pkey" PRIMARY KEY ("workspaceId","studentId","tagId")
);

-- CreateTable
CREATE TABLE "Recurrence" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "classId" TEXT NOT NULL,
    "timezone" VARCHAR(64) NOT NULL,
    "localStartDate" DATE NOT NULL,
    "rule" JSONB NOT NULL,
    "status" "RecurrenceStatus" NOT NULL DEFAULT 'ACTIVE',
    "splitFromId" TEXT,
    "createdById" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "Recurrence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Lesson" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "classId" TEXT NOT NULL,
    "recurrenceId" TEXT,
    "makeupForId" TEXT,
    "code" VARCHAR(20) NOT NULL,
    "title" VARCHAR(150),
    "startsAt" TIMESTAMPTZ NOT NULL,
    "endsAt" TIMESTAMPTZ NOT NULL,
    "timezone" VARCHAR(64) NOT NULL,
    "localOrigin" JSONB NOT NULL,
    "mode" "LessonMode" NOT NULL,
    "modeOverridden" BOOLEAN NOT NULL DEFAULT false,
    "location" VARCHAR(300),
    "meetingUrlCipher" BYTEA,
    "meetingUrlKeyVer" INTEGER,
    "plan" VARCHAR(5000),
    "kind" "LessonKind" NOT NULL DEFAULT 'REGULAR',
    "status" "LessonStatus" NOT NULL DEFAULT 'DRAFT',
    "isSeriesException" BOOLEAN NOT NULL DEFAULT false,
    "publishedAt" TIMESTAMPTZ,
    "cancelledAt" TIMESTAMPTZ,
    "cancelReason" VARCHAR(1000),
    "completedAt" TIMESTAMPTZ,
    "completionNote" VARCHAR(1000),
    "pastCreationReason" VARCHAR(1000),
    "attendanceVersion" INTEGER NOT NULL DEFAULT 0,
    "createdById" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "Lesson_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LessonPrivateNote" (
    "lessonId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "body" VARCHAR(5000) NOT NULL,
    "updatedById" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "LessonPrivateNote_pkey" PRIMARY KEY ("lessonId")
);

-- CreateTable
CREATE TABLE "LessonRevision" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "lessonId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "kind" "LessonRevisionKind" NOT NULL,
    "scope" "LessonChangeScope",
    "before" JSONB,
    "after" JSONB,
    "reason" VARCHAR(1000),
    "actorId" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LessonRevision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LessonJoinEvent" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "lessonId" TEXT NOT NULL,
    "membershipId" TEXT NOT NULL,
    "outcome" "LessonJoinOutcome" NOT NULL,
    "clickedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LessonJoinEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Holiday" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT,
    "date" DATE NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Holiday_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReminderDispatch" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "lessonId" TEXT NOT NULL,
    "kind" "ReminderKind" NOT NULL,
    "lessonVersion" INTEGER NOT NULL,
    "userId" TEXT NOT NULL,
    "outboxEventId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReminderDispatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AttendanceRoster" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "lessonId" TEXT NOT NULL,
    "membershipId" TEXT NOT NULL,
    "eligible" BOOLEAN NOT NULL,
    "ineligibleReason" "RosterIneligibleReason",
    "exceptionReason" VARCHAR(1000),
    "exceptionById" TEXT,
    "asOf" TIMESTAMPTZ NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "AttendanceRoster_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Attendance" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "rosterId" TEXT NOT NULL,
    "absenceRequestId" TEXT,
    "status" "AttendanceStatus" NOT NULL,
    "lateMinutes" INTEGER,
    "earlyLeaveMinutes" INTEGER,
    "studentNote" VARCHAR(1000),
    "recordedById" TEXT NOT NULL,
    "recordedAt" TIMESTAMPTZ NOT NULL,
    "firstRecordedAt" TIMESTAMPTZ NOT NULL,
    "voidedAt" TIMESTAMPTZ,
    "voidReason" VARCHAR(1000),
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "Attendance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AttendancePrivateNote" (
    "attendanceId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "body" VARCHAR(2000) NOT NULL,
    "updatedById" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "AttendancePrivateNote_pkey" PRIMARY KEY ("attendanceId")
);

-- CreateTable
CREATE TABLE "AttendanceRevision" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "attendanceId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "kind" "AttendanceRevisionKind" NOT NULL,
    "before" JSONB,
    "after" JSONB,
    "reason" VARCHAR(1000),
    "actorId" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AttendanceRevision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AttendanceDraft" (
    "lessonId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "basedOnVersion" INTEGER NOT NULL,
    "updatedById" TEXT NOT NULL,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "AttendanceDraft_pkey" PRIMARY KEY ("lessonId")
);

-- CreateTable
CREATE TABLE "AbsenceRequest" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "lessonId" TEXT NOT NULL,
    "membershipId" TEXT NOT NULL,
    "code" VARCHAR(20) NOT NULL,
    "status" "AbsenceStatus" NOT NULL DEFAULT 'PENDING',
    "reason" VARCHAR(1000),
    "reviewNote" VARCHAR(1000),
    "rejectReason" VARCHAR(1000),
    "source" "AbsenceSource" NOT NULL,
    "lessonVersion" INTEGER NOT NULL,
    "needsReconfirm" BOOLEAN NOT NULL DEFAULT false,
    "afterStartException" VARCHAR(1000),
    "requestedById" TEXT NOT NULL,
    "requestedAt" TIMESTAMPTZ NOT NULL,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMPTZ,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "AbsenceRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AbsenceRevision" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "kind" "AbsenceRevisionKind" NOT NULL,
    "snapshot" JSONB NOT NULL,
    "actorId" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AbsenceRevision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AttendanceDispute" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "attendanceId" TEXT NOT NULL,
    "requestedById" TEXT NOT NULL,
    "body" VARCHAR(1000) NOT NULL,
    "status" "DisputeStatus" NOT NULL DEFAULT 'OPEN',
    "response" VARCHAR(1000),
    "resolvedById" TEXT,
    "resolvedAt" TIMESTAMPTZ,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "AttendanceDispute_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MembershipRequest_workspaceId_status_createdAt_idx" ON "MembershipRequest"("workspaceId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "MembershipRequest_workspaceId_membershipId_idx" ON "MembershipRequest"("workspaceId", "membershipId");

-- CreateIndex
CREATE UNIQUE INDEX "MembershipRequest_workspaceId_id_key" ON "MembershipRequest"("workspaceId", "id");

-- CreateIndex
CREATE INDEX "StudentNote_workspaceId_studentId_idx" ON "StudentNote"("workspaceId", "studentId");

-- CreateIndex
CREATE UNIQUE INDEX "StudentNote_workspaceId_id_key" ON "StudentNote"("workspaceId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "StudentTag_workspaceId_id_key" ON "StudentTag"("workspaceId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "StudentTag_workspaceId_normalizedLabel_key" ON "StudentTag"("workspaceId", "normalizedLabel");

-- CreateIndex
CREATE INDEX "StudentTagLink_workspaceId_tagId_idx" ON "StudentTagLink"("workspaceId", "tagId");

-- CreateIndex
CREATE INDEX "Recurrence_workspaceId_classId_status_idx" ON "Recurrence"("workspaceId", "classId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Recurrence_workspaceId_id_key" ON "Recurrence"("workspaceId", "id");

-- CreateIndex
CREATE INDEX "Lesson_workspaceId_classId_startsAt_idx" ON "Lesson"("workspaceId", "classId", "startsAt");

-- CreateIndex
CREATE INDEX "Lesson_workspaceId_status_startsAt_idx" ON "Lesson"("workspaceId", "status", "startsAt");

-- CreateIndex
CREATE INDEX "Lesson_workspaceId_recurrenceId_idx" ON "Lesson"("workspaceId", "recurrenceId");

-- CreateIndex
CREATE INDEX "Lesson_status_startsAt_idx" ON "Lesson"("status", "startsAt");

-- CreateIndex
CREATE UNIQUE INDEX "Lesson_workspaceId_id_key" ON "Lesson"("workspaceId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Lesson_workspaceId_classId_code_key" ON "Lesson"("workspaceId", "classId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "LessonPrivateNote_workspaceId_lessonId_key" ON "LessonPrivateNote"("workspaceId", "lessonId");

-- CreateIndex
CREATE UNIQUE INDEX "LessonRevision_workspaceId_lessonId_version_key" ON "LessonRevision"("workspaceId", "lessonId", "version");

-- CreateIndex
CREATE INDEX "LessonJoinEvent_workspaceId_lessonId_clickedAt_idx" ON "LessonJoinEvent"("workspaceId", "lessonId", "clickedAt");

-- CreateIndex
CREATE INDEX "LessonJoinEvent_clickedAt_idx" ON "LessonJoinEvent"("clickedAt");

-- CreateIndex
CREATE INDEX "Holiday_date_idx" ON "Holiday"("date");

-- CreateIndex
CREATE UNIQUE INDEX "ReminderDispatch_workspaceId_lessonId_kind_lessonVersion_us_key" ON "ReminderDispatch"("workspaceId", "lessonId", "kind", "lessonVersion", "userId");

-- CreateIndex
CREATE INDEX "AttendanceRoster_workspaceId_membershipId_idx" ON "AttendanceRoster"("workspaceId", "membershipId");

-- CreateIndex
CREATE UNIQUE INDEX "AttendanceRoster_workspaceId_id_key" ON "AttendanceRoster"("workspaceId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "AttendanceRoster_workspaceId_lessonId_membershipId_key" ON "AttendanceRoster"("workspaceId", "lessonId", "membershipId");

-- CreateIndex
CREATE UNIQUE INDEX "Attendance_workspaceId_id_key" ON "Attendance"("workspaceId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Attendance_workspaceId_rosterId_key" ON "Attendance"("workspaceId", "rosterId");

-- CreateIndex
CREATE UNIQUE INDEX "AttendancePrivateNote_workspaceId_attendanceId_key" ON "AttendancePrivateNote"("workspaceId", "attendanceId");

-- CreateIndex
CREATE UNIQUE INDEX "AttendanceRevision_workspaceId_attendanceId_version_key" ON "AttendanceRevision"("workspaceId", "attendanceId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "AttendanceDraft_workspaceId_lessonId_key" ON "AttendanceDraft"("workspaceId", "lessonId");

-- CreateIndex
CREATE INDEX "AbsenceRequest_workspaceId_lessonId_status_idx" ON "AbsenceRequest"("workspaceId", "lessonId", "status");

-- CreateIndex
CREATE INDEX "AbsenceRequest_workspaceId_membershipId_status_idx" ON "AbsenceRequest"("workspaceId", "membershipId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "AbsenceRequest_workspaceId_id_key" ON "AbsenceRequest"("workspaceId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "AbsenceRequest_workspaceId_code_key" ON "AbsenceRequest"("workspaceId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "AbsenceRevision_workspaceId_requestId_version_key" ON "AbsenceRevision"("workspaceId", "requestId", "version");

-- CreateIndex
CREATE INDEX "AttendanceDispute_workspaceId_status_createdAt_idx" ON "AttendanceDispute"("workspaceId", "status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "AttendanceDispute_workspaceId_id_key" ON "AttendanceDispute"("workspaceId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "MembershipChange_workspaceId_id_key" ON "MembershipChange"("workspaceId", "id");

-- AddForeignKey
ALTER TABLE "MembershipChange" ADD CONSTRAINT "MembershipChange_workspaceId_correctsId_fkey" FOREIGN KEY ("workspaceId", "correctsId") REFERENCES "MembershipChange"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipRequest" ADD CONSTRAINT "MembershipRequest_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipRequest" ADD CONSTRAINT "MembershipRequest_workspaceId_membershipId_fkey" FOREIGN KEY ("workspaceId", "membershipId") REFERENCES "Membership"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentNote" ADD CONSTRAINT "StudentNote_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentNote" ADD CONSTRAINT "StudentNote_workspaceId_studentId_fkey" FOREIGN KEY ("workspaceId", "studentId") REFERENCES "WorkspaceStudent"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentNote" ADD CONSTRAINT "StudentNote_workspaceId_classId_fkey" FOREIGN KEY ("workspaceId", "classId") REFERENCES "Classroom"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentTag" ADD CONSTRAINT "StudentTag_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentTagLink" ADD CONSTRAINT "StudentTagLink_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentTagLink" ADD CONSTRAINT "StudentTagLink_workspaceId_studentId_fkey" FOREIGN KEY ("workspaceId", "studentId") REFERENCES "WorkspaceStudent"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentTagLink" ADD CONSTRAINT "StudentTagLink_workspaceId_tagId_fkey" FOREIGN KEY ("workspaceId", "tagId") REFERENCES "StudentTag"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Recurrence" ADD CONSTRAINT "Recurrence_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Recurrence" ADD CONSTRAINT "Recurrence_workspaceId_classId_fkey" FOREIGN KEY ("workspaceId", "classId") REFERENCES "Classroom"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Recurrence" ADD CONSTRAINT "Recurrence_workspaceId_splitFromId_fkey" FOREIGN KEY ("workspaceId", "splitFromId") REFERENCES "Recurrence"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Lesson" ADD CONSTRAINT "Lesson_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Lesson" ADD CONSTRAINT "Lesson_workspaceId_classId_fkey" FOREIGN KEY ("workspaceId", "classId") REFERENCES "Classroom"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Lesson" ADD CONSTRAINT "Lesson_workspaceId_recurrenceId_fkey" FOREIGN KEY ("workspaceId", "recurrenceId") REFERENCES "Recurrence"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Lesson" ADD CONSTRAINT "Lesson_workspaceId_makeupForId_fkey" FOREIGN KEY ("workspaceId", "makeupForId") REFERENCES "Lesson"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonPrivateNote" ADD CONSTRAINT "LessonPrivateNote_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonPrivateNote" ADD CONSTRAINT "LessonPrivateNote_workspaceId_lessonId_fkey" FOREIGN KEY ("workspaceId", "lessonId") REFERENCES "Lesson"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonRevision" ADD CONSTRAINT "LessonRevision_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonRevision" ADD CONSTRAINT "LessonRevision_workspaceId_lessonId_fkey" FOREIGN KEY ("workspaceId", "lessonId") REFERENCES "Lesson"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonJoinEvent" ADD CONSTRAINT "LessonJoinEvent_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonJoinEvent" ADD CONSTRAINT "LessonJoinEvent_workspaceId_lessonId_fkey" FOREIGN KEY ("workspaceId", "lessonId") REFERENCES "Lesson"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonJoinEvent" ADD CONSTRAINT "LessonJoinEvent_workspaceId_membershipId_fkey" FOREIGN KEY ("workspaceId", "membershipId") REFERENCES "Membership"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Holiday" ADD CONSTRAINT "Holiday_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReminderDispatch" ADD CONSTRAINT "ReminderDispatch_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReminderDispatch" ADD CONSTRAINT "ReminderDispatch_workspaceId_lessonId_fkey" FOREIGN KEY ("workspaceId", "lessonId") REFERENCES "Lesson"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttendanceRoster" ADD CONSTRAINT "AttendanceRoster_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttendanceRoster" ADD CONSTRAINT "AttendanceRoster_workspaceId_lessonId_fkey" FOREIGN KEY ("workspaceId", "lessonId") REFERENCES "Lesson"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttendanceRoster" ADD CONSTRAINT "AttendanceRoster_workspaceId_membershipId_fkey" FOREIGN KEY ("workspaceId", "membershipId") REFERENCES "Membership"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attendance" ADD CONSTRAINT "Attendance_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attendance" ADD CONSTRAINT "Attendance_workspaceId_rosterId_fkey" FOREIGN KEY ("workspaceId", "rosterId") REFERENCES "AttendanceRoster"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attendance" ADD CONSTRAINT "Attendance_workspaceId_absenceRequestId_fkey" FOREIGN KEY ("workspaceId", "absenceRequestId") REFERENCES "AbsenceRequest"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttendancePrivateNote" ADD CONSTRAINT "AttendancePrivateNote_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttendancePrivateNote" ADD CONSTRAINT "AttendancePrivateNote_workspaceId_attendanceId_fkey" FOREIGN KEY ("workspaceId", "attendanceId") REFERENCES "Attendance"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttendanceRevision" ADD CONSTRAINT "AttendanceRevision_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttendanceRevision" ADD CONSTRAINT "AttendanceRevision_workspaceId_attendanceId_fkey" FOREIGN KEY ("workspaceId", "attendanceId") REFERENCES "Attendance"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttendanceDraft" ADD CONSTRAINT "AttendanceDraft_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttendanceDraft" ADD CONSTRAINT "AttendanceDraft_workspaceId_lessonId_fkey" FOREIGN KEY ("workspaceId", "lessonId") REFERENCES "Lesson"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AbsenceRequest" ADD CONSTRAINT "AbsenceRequest_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AbsenceRequest" ADD CONSTRAINT "AbsenceRequest_workspaceId_lessonId_fkey" FOREIGN KEY ("workspaceId", "lessonId") REFERENCES "Lesson"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AbsenceRequest" ADD CONSTRAINT "AbsenceRequest_workspaceId_membershipId_fkey" FOREIGN KEY ("workspaceId", "membershipId") REFERENCES "Membership"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AbsenceRevision" ADD CONSTRAINT "AbsenceRevision_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AbsenceRevision" ADD CONSTRAINT "AbsenceRevision_workspaceId_requestId_fkey" FOREIGN KEY ("workspaceId", "requestId") REFERENCES "AbsenceRequest"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttendanceDispute" ADD CONSTRAINT "AttendanceDispute_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttendanceDispute" ADD CONSTRAINT "AttendanceDispute_workspaceId_attendanceId_fkey" FOREIGN KEY ("workspaceId", "attendanceId") REFERENCES "Attendance"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;



-- ===========================================================================
-- M03 — ràng buộc, trigger, RLS, hàm projection viết tay (Prisma không biểu
-- diễn được). Thiết kế: docs/02-tong-quan/m03-thiet-ke-chi-tiet.md mục 5–6,
-- 8.1, 8.5; ADR 0006.
-- Ngữ cảnh mới: app.actor_role = 'MEMBER' + app.membership_id (học viên ghi
-- vào workspace giáo viên, service đặt sau khi xác minh membership).
-- ===========================================================================

-- Q09: exclusion chống trùng lịch cần btree_gist (contrib có sẵn trong image).
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- --- Partial unique / unique đặc biệt ----------------------------------------
CREATE UNIQUE INDEX "membership_request_pending" ON "MembershipRequest" ("workspaceId", "membershipId") WHERE "status" = 'PENDING';
CREATE UNIQUE INDEX "student_note_scope" ON "StudentNote" ("workspaceId", "studentId", "classId") NULLS NOT DISTINCT;
CREATE UNIQUE INDEX "holiday_scope_date" ON "Holiday" ("workspaceId", "date") NULLS NOT DISTINCT;
CREATE UNIQUE INDEX "lesson_makeup_live" ON "Lesson" ("workspaceId", "makeupForId") WHERE "makeupForId" IS NOT NULL AND "status" <> 'CANCELLED';
CREATE UNIQUE INDEX "absence_current" ON "AbsenceRequest" ("workspaceId", "lessonId", "membershipId") WHERE "status" IN ('PENDING', 'APPROVED');
CREATE UNIQUE INDEX "dispute_open" ON "AttendanceDispute" ("workspaceId", "attendanceId") WHERE "status" = 'OPEN';

-- --- Exclusion: không trùng giờ trong workspace (M03-D04) --------------------
-- Nửa mở [start, end): hai buổi tiếp giáp không trùng. Nháp/đã hủy không tính (Q01).
ALTER TABLE "Lesson" ADD CONSTRAINT "lesson_no_overlap"
  EXCLUDE USING gist ("workspaceId" WITH =, tstzrange("startsAt", "endsAt", '[)') WITH &&)
  WHERE ("status" IN ('SCHEDULED', 'COMPLETED'));

-- --- CHECK -------------------------------------------------------------------
ALTER TABLE "CodeCounter" DROP CONSTRAINT "code_counter_series";
ALTER TABLE "CodeCounter" ADD CONSTRAINT "code_counter_series" CHECK ("series" IN ('KH', 'L', 'DK', 'LM', 'HV', 'HP', 'BV') AND "nextValue" >= 1);

-- F-03: allowlist nguồn MembershipChange (M02 + M03). NOT VALID rồi VALIDATE để
-- không khóa bảng lâu khi đã có dữ liệu.
ALTER TABLE "MembershipChange" ADD CONSTRAINT "membership_change_source" CHECK ("source" IN (
  'INVITATION_ACCEPTED', 'TEACHER_ADDED', 'CLASS_COMPLETION', 'CLASS_REOPEN',
  'TEACHER_PAUSE', 'STUDENT_REQUEST', 'TEACHER_RETURN', 'TEACHER_WITHDRAW', 'HISTORY_CORRECTION')) NOT VALID;
ALTER TABLE "MembershipChange" VALIDATE CONSTRAINT "membership_change_source";
ALTER TABLE "MembershipChange"
  ADD CONSTRAINT "membership_change_correction" CHECK (("source" = 'HISTORY_CORRECTION') = ("correctsId" IS NOT NULL)),
  ADD CONSTRAINT "membership_change_void_reason" CHECK ("voidedAt" IS NULL OR "voidReason" IS NOT NULL);

ALTER TABLE "Classroom" ADD CONSTRAINT "class_late_threshold" CHECK ("lateThresholdMinutes" IS NULL OR "lateThresholdMinutes" BETWEEN 1 AND 60),
  ADD CONSTRAINT "class_next_lesson_seq" CHECK ("nextLessonSeq" >= 1);
ALTER TABLE "Membership" ADD CONSTRAINT "membership_paused_since" CHECK ("pausedSince" IS NULL OR "status" = 'PAUSED');

ALTER TABLE "MembershipRequest"
  ADD CONSTRAINT "membership_request_reject_reason" CHECK ("status" <> 'REJECTED' OR "reviewReason" IS NOT NULL),
  ADD CONSTRAINT "membership_request_return_date" CHECK ("expectedReturn" IS NULL OR "kind" = 'PAUSE');
ALTER TABLE "StudentNote" ADD CONSTRAINT "student_note_body" CHECK (char_length(btrim("body")) >= 1);
ALTER TABLE "StudentTag" ADD CONSTRAINT "student_tag_label" CHECK (char_length(btrim("label")) BETWEEN 1 AND 30);
ALTER TABLE "Recurrence" ADD CONSTRAINT "recurrence_rule_object" CHECK (jsonb_typeof("rule") = 'object');

ALTER TABLE "Lesson"
  ADD CONSTRAINT "lesson_duration" CHECK ("endsAt" > "startsAt" AND "endsAt" - "startsAt" BETWEEN interval '15 minutes' AND interval '12 hours'),
  ADD CONSTRAINT "lesson_makeup_link" CHECK (("kind" = 'MAKEUP') = ("makeupForId" IS NOT NULL)),
  ADD CONSTRAINT "lesson_makeup_not_self" CHECK ("makeupForId" IS NULL OR "makeupForId" <> "id"),
  ADD CONSTRAINT "lesson_cancel_reason" CHECK ("status" <> 'CANCELLED' OR ("cancelReason" IS NOT NULL AND "cancelledAt" IS NOT NULL)),
  ADD CONSTRAINT "lesson_completed_at" CHECK ("status" <> 'COMPLETED' OR "completedAt" IS NOT NULL),
  ADD CONSTRAINT "lesson_published" CHECK ("status" = 'DRAFT' OR "publishedAt" IS NOT NULL),
  ADD CONSTRAINT "lesson_meeting_url_online" CHECK ("meetingUrlCipher" IS NULL OR "mode" = 'ONLINE'),
  ADD CONSTRAINT "lesson_meeting_url_key" CHECK (("meetingUrlCipher" IS NULL) = ("meetingUrlKeyVer" IS NULL)),
  ADD CONSTRAINT "lesson_origin_object" CHECK (jsonb_typeof("localOrigin") = 'object'),
  ADD CONSTRAINT "lesson_versions" CHECK ("version" >= 0 AND "attendanceVersion" >= 0);
ALTER TABLE "AttendanceRoster"
  ADD CONSTRAINT "roster_reason" CHECK ("eligible" OR "ineligibleReason" IS NOT NULL),
  ADD CONSTRAINT "roster_exception" CHECK ("exceptionReason" IS NULL OR ("eligible" AND "exceptionById" IS NOT NULL));
ALTER TABLE "Attendance"
  ADD CONSTRAINT "attendance_minutes" CHECK (("lateMinutes" IS NULL OR "lateMinutes" BETWEEN 0 AND 720)
    AND ("earlyLeaveMinutes" IS NULL OR "earlyLeaveMinutes" BETWEEN 0 AND 720)),
  ADD CONSTRAINT "attendance_late_only" CHECK ("lateMinutes" IS NULL OR "status" = 'LATE'),
  ADD CONSTRAINT "attendance_void_reason" CHECK ("voidedAt" IS NULL OR "voidReason" IS NOT NULL),
  ADD CONSTRAINT "attendance_first_recorded" CHECK ("firstRecordedAt" <= "recordedAt");
ALTER TABLE "AttendanceRevision" ADD CONSTRAINT "attendance_revision_reason" CHECK ("kind" = 'CREATED' OR "reason" IS NOT NULL);
ALTER TABLE "AbsenceRequest"
  ADD CONSTRAINT "absence_reject_reason" CHECK ("status" <> 'REJECTED' OR "rejectReason" IS NOT NULL),
  ADD CONSTRAINT "absence_code" CHECK ("code" ~ '^BV[0-9]{3,}$');
ALTER TABLE "AttendanceDispute" ADD CONSTRAINT "dispute_body" CHECK (char_length(btrim("body")) >= 1);
ALTER TABLE "Lesson" ADD CONSTRAINT "lesson_code" CHECK ("code" ~ '^B[0-9]{3,}$');

-- --- Cột bất biến (dùng lại m02_guard_immutable: chỉ cho đổi khi giá trị cũ null)
CREATE TRIGGER membership_request_immutable BEFORE UPDATE ON "MembershipRequest" FOR EACH ROW EXECUTE FUNCTION m02_guard_immutable('workspaceId', 'membershipId', 'kind', 'requestedById');
CREATE TRIGGER student_note_immutable BEFORE UPDATE ON "StudentNote" FOR EACH ROW EXECUTE FUNCTION m02_guard_immutable('workspaceId', 'studentId', 'classId');
CREATE TRIGGER recurrence_immutable BEFORE UPDATE ON "Recurrence" FOR EACH ROW EXECUTE FUNCTION m02_guard_immutable('workspaceId', 'classId', 'splitFromId', 'createdById');
CREATE TRIGGER lesson_immutable BEFORE UPDATE ON "Lesson" FOR EACH ROW EXECUTE FUNCTION m02_guard_immutable('workspaceId', 'classId', 'code', 'makeupForId', 'kind', 'createdById');
CREATE TRIGGER roster_immutable BEFORE UPDATE ON "AttendanceRoster" FOR EACH ROW EXECUTE FUNCTION m02_guard_immutable('workspaceId', 'lessonId', 'membershipId');
CREATE TRIGGER attendance_immutable BEFORE UPDATE ON "Attendance" FOR EACH ROW EXECUTE FUNCTION m02_guard_immutable('workspaceId', 'rosterId', 'firstRecordedAt', 'voidedAt');
CREATE TRIGGER absence_immutable BEFORE UPDATE ON "AbsenceRequest" FOR EACH ROW EXECUTE FUNCTION m02_guard_immutable('workspaceId', 'lessonId', 'membershipId', 'code', 'source', 'requestedById', 'requestedAt');
CREATE TRIGGER dispute_immutable BEFORE UPDATE ON "AttendanceDispute" FOR EACH ROW EXECUTE FUNCTION m02_guard_immutable('workspaceId', 'attendanceId', 'requestedById', 'body');
-- Sửa sai lịch sử (STUDENT-043): MembershipChange chỉ được đặt voidedAt/voidReason
-- MỘT lần; mọi cột khác bất biến. Quyền UPDATE runtime chỉ cấp trên hai cột này.
CREATE TRIGGER membership_change_immutable BEFORE UPDATE ON "MembershipChange" FOR EACH ROW EXECUTE FUNCTION m02_guard_immutable(
  'workspaceId', 'membershipId', 'fromStatus', 'toStatus', 'keepSeat', 'reason', 'source', 'effectiveAt', 'recordedAt', 'actorId', 'correctsId', 'voidedAt', 'voidReason');

-- Bảng append-only: chặn UPDATE kể cả khi lỡ cấp quyền.
CREATE OR REPLACE FUNCTION m03_forbid_update() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'M03_APPEND_ONLY %', TG_TABLE_NAME USING ERRCODE = '23514';
END $$;
CREATE TRIGGER lesson_revision_append_only BEFORE UPDATE ON "LessonRevision" FOR EACH ROW EXECUTE FUNCTION m03_forbid_update();
CREATE TRIGGER lesson_join_append_only BEFORE UPDATE ON "LessonJoinEvent" FOR EACH ROW EXECUTE FUNCTION m03_forbid_update();
CREATE TRIGGER reminder_append_only BEFORE UPDATE ON "ReminderDispatch" FOR EACH ROW EXECUTE FUNCTION m03_forbid_update();
CREATE TRIGGER attendance_revision_append_only BEFORE UPDATE ON "AttendanceRevision" FOR EACH ROW EXECUTE FUNCTION m03_forbid_update();
CREATE TRIGGER absence_revision_append_only BEFORE UPDATE ON "AbsenceRevision" FOR EACH ROW EXECUTE FUNCTION m03_forbid_update();

-- --- Nhất quán chéo thực thể (hoãn tới cuối transaction) --------------------
CREATE OR REPLACE FUNCTION m03_check_links() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME = 'Lesson' THEN
    IF NEW."recurrenceId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Recurrence" r WHERE r.id = NEW."recurrenceId" AND r."classId" = NEW."classId") THEN
      RAISE EXCEPTION 'M03_LINK_MISMATCH lesson.recurrence' USING ERRCODE = '23514';
    END IF;
    IF NEW."makeupForId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Lesson" l WHERE l.id = NEW."makeupForId" AND l."classId" = NEW."classId") THEN
      RAISE EXCEPTION 'M03_LINK_MISMATCH lesson.makeupFor' USING ERRCODE = '23514';
    END IF;
  ELSIF TG_TABLE_NAME = 'Recurrence' THEN
    IF NEW."splitFromId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Recurrence" r WHERE r.id = NEW."splitFromId" AND r."classId" = NEW."classId") THEN
      RAISE EXCEPTION 'M03_LINK_MISMATCH recurrence.splitFrom' USING ERRCODE = '23514';
    END IF;
  ELSIF TG_TABLE_NAME IN ('AttendanceRoster', 'AbsenceRequest') THEN
    IF NOT EXISTS (SELECT 1 FROM "Lesson" l JOIN "Membership" m ON m."classId" = l."classId"
                   WHERE l.id = NEW."lessonId" AND m.id = NEW."membershipId") THEN
      RAISE EXCEPTION 'M03_LINK_MISMATCH %.membership', TG_TABLE_NAME USING ERRCODE = '23514';
    END IF;
  ELSIF TG_TABLE_NAME = 'Attendance' THEN
    IF NEW."absenceRequestId" IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM "AttendanceRoster" r JOIN "AbsenceRequest" a
        ON a."lessonId" = r."lessonId" AND a."membershipId" = r."membershipId"
      WHERE r.id = NEW."rosterId" AND a.id = NEW."absenceRequestId") THEN
      RAISE EXCEPTION 'M03_LINK_MISMATCH attendance.absence' USING ERRCODE = '23514';
    END IF;
  ELSIF TG_TABLE_NAME = 'StudentNote' THEN
    IF NEW."classId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Membership" m WHERE m."classId" = NEW."classId" AND m."studentId" = NEW."studentId") THEN
      RAISE EXCEPTION 'M03_LINK_MISMATCH studentNote.class' USING ERRCODE = '23514';
    END IF;
  ELSIF TG_TABLE_NAME = 'MembershipChange' THEN
    IF NEW."correctsId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "MembershipChange" c WHERE c.id = NEW."correctsId" AND c."membershipId" = NEW."membershipId") THEN
      RAISE EXCEPTION 'M03_LINK_MISMATCH membershipChange.corrects' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NULL;
END $$;

CREATE CONSTRAINT TRIGGER lesson_links AFTER INSERT OR UPDATE ON "Lesson" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION m03_check_links();
CREATE CONSTRAINT TRIGGER recurrence_links AFTER INSERT OR UPDATE ON "Recurrence" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION m03_check_links();
CREATE CONSTRAINT TRIGGER roster_links AFTER INSERT OR UPDATE ON "AttendanceRoster" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION m03_check_links();
CREATE CONSTRAINT TRIGGER absence_links AFTER INSERT OR UPDATE ON "AbsenceRequest" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION m03_check_links();
CREATE CONSTRAINT TRIGGER attendance_links AFTER INSERT OR UPDATE ON "Attendance" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION m03_check_links();
CREATE CONSTRAINT TRIGGER student_note_links AFTER INSERT OR UPDATE ON "StudentNote" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION m03_check_links();
CREATE CONSTRAINT TRIGGER membership_change_links AFTER INSERT ON "MembershipChange" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION m03_check_links();

-- --- Quyền sở hữu tra cứu cho hàm SECURITY DEFINER ---------------------------
-- (Workspace, Classroom đã có policy *_owner_lookup từ M02.)
DO $$
BEGIN
  EXECUTE format('CREATE POLICY "membership_owner_lookup" ON "Membership" FOR SELECT TO %I USING (true)', current_user);
  EXECUTE format('CREATE POLICY "membership_change_owner_lookup" ON "MembershipChange" FOR SELECT TO %I USING (true)', current_user);
  EXECUTE format('CREATE POLICY "workspace_student_owner_lookup" ON "WorkspaceStudent" FOR SELECT TO %I USING (true)', current_user);
  EXECUTE format('CREATE POLICY "lesson_owner_lookup" ON "Lesson" FOR SELECT TO %I USING (true)', current_user);
END $$;

-- --- Hàm thuần: trạng thái tại thời điểm và khoảng hiệu lực (mục 8.1) --------
-- Cùng logic với statusAt/episodeWindow ở services/m03/shared/eligibility.ts;
-- bảng ca test dùng chung (tests/integration/m03-foundation.test.ts).
-- Thứ tự: effectiveAt, rồi recordedAt, rồi id; bỏ bản ghi đã voidedAt.
CREATE OR REPLACE FUNCTION m03_status_at(p_membership_id text, p_at timestamptz)
RETURNS "MembershipStatus"
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT c."toStatus" FROM "MembershipChange" c
  WHERE c."membershipId" = p_membership_id AND c."voidedAt" IS NULL AND c."effectiveAt" <= p_at
  ORDER BY c."effectiveAt" DESC, c."recordedAt" DESC, c.id DESC
  LIMIT 1
$$;

-- Khoảng hiệu lực [start, end) của membership: start = lần vào lớp đầu tiên,
-- end = thời điểm vào trạng thái kết thúc hiện tại (WITHDRAWN/TRANSFERRED/
-- COMPLETED) hoặc vô hạn khi còn ACTIVE/PAUSED.
CREATE OR REPLACE FUNCTION m03_episode_window(p_membership_id text)
RETURNS TABLE ("startAt" timestamptz, "endAt" timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  WITH ch AS (
    SELECT c."toStatus", c."effectiveAt",
      row_number() OVER (ORDER BY c."effectiveAt" DESC, c."recordedAt" DESC, c.id DESC) AS rn
    FROM "MembershipChange" c
    WHERE c."membershipId" = p_membership_id AND c."voidedAt" IS NULL
  )
  SELECT
    (SELECT min(ch."effectiveAt") FROM ch),
    (SELECT CASE WHEN ch."toStatus" IN ('WITHDRAWN', 'TRANSFERRED', 'COMPLETED') THEN ch."effectiveAt" END
       FROM ch WHERE ch.rn = 1)
$$;

-- Membership của người dùng hiện tại (app.user_id) — dùng trong policy học viên.
CREATE OR REPLACE FUNCTION app_my_membership_ids()
RETURNS SETOF text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT m.id FROM "Membership" m JOIN "WorkspaceStudent" ws ON ws.id = m."studentId"
  WHERE ws."userId" = NULLIF(current_setting('app.user_id', true), '')
$$;

-- Ngữ cảnh MEMBER hợp lệ: membership_id thuộc app.user_id và đúng workspace.
CREATE OR REPLACE FUNCTION m03_member_ok()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT current_setting('app.actor_role', true) = 'MEMBER' AND EXISTS (
    SELECT 1 FROM "Membership" m JOIN "WorkspaceStudent" ws ON ws.id = m."studentId"
    WHERE m.id = NULLIF(current_setting('app.membership_id', true), '')
      AND m."workspaceId" = current_setting('app.workspace_id', true)
      AND ws."userId" = NULLIF(current_setting('app.user_id', true), ''))
$$;

-- Tra workspace của một membership thuộc người dùng hiện tại (trước khi đặt MEMBER).
CREATE OR REPLACE FUNCTION m03_member_workspace(p_membership_id text)
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT m."workspaceId" FROM "Membership" m JOIN "WorkspaceStudent" ws ON ws.id = m."studentId"
  WHERE m.id = p_membership_id AND ws."userId" = NULLIF(current_setting('app.user_id', true), '')
$$;

-- --- Projection lịch cho học viên (M03-D08) ----------------------------------
-- Không trả cipher/ghi chú riêng/lý do tạo buổi quá khứ.
CREATE OR REPLACE FUNCTION member_lessons(p_from timestamptz, p_to timestamptz)
RETURNS TABLE (
  id text, code text, "workspaceId" text, "classId" text, "membershipId" text,
  "membershipStatus" "MembershipStatus", title text, "startsAt" timestamptz, "endsAt" timestamptz,
  timezone text, mode "LessonMode", location text, "hasMeetingLink" boolean, plan text,
  kind "LessonKind", status "LessonStatus", "cancelReason" text, version integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT l.id, l.code, l."workspaceId", l."classId", m.id, m.status, l.title, l."startsAt", l."endsAt",
    l.timezone, l.mode, l.location, l."meetingUrlCipher" IS NOT NULL, l.plan,
    l.kind, l.status, l."cancelReason", l.version
  FROM "Membership" m
  JOIN "WorkspaceStudent" ws ON ws.id = m."studentId"
  CROSS JOIN LATERAL m03_episode_window(m.id) w
  JOIN "Lesson" l ON l."classId" = m."classId"
  WHERE ws."userId" = NULLIF(current_setting('app.user_id', true), '')
    AND p_to > p_from AND p_to - p_from <= interval '400 days'
    AND l."startsAt" >= p_from AND l."startsAt" < p_to
    AND l.status <> 'DRAFT' AND l."publishedAt" IS NOT NULL
    AND w."startAt" IS NOT NULL AND l."startsAt" >= w."startAt"
    AND (w."endAt" IS NULL OR l."startsAt" < w."endAt")
  ORDER BY l."startsAt", l.id
$$;

-- Kiểm tra vào lớp (mục 8.5) bằng giờ database. Cipher chỉ trả khi ALLOWED;
-- giải mã ở service. Cửa sổ do service truyền theo cấu hình, kẹp theo biên.
CREATE OR REPLACE FUNCTION member_lesson_join(p_lesson_id text, p_open_before integer, p_close_after integer)
RETURNS TABLE (
  outcome text, "lessonId" text, "workspaceId" text, "classId" text, "membershipId" text,
  "startsAt" timestamptz, "endsAt" timestamptz, "opensAt" timestamptz, "closesAt" timestamptz,
  timezone text, mode "LessonMode", location text, cipher bytea, "keyVersion" integer)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  v_user text := NULLIF(current_setting('app.user_id', true), '');
  v_now timestamptz := clock_timestamp();
  v_lesson "Lesson"%ROWTYPE;
  v_member "Membership"%ROWTYPE;
  v_opens timestamptz;
  v_closes timestamptz;
  v_outcome text;
BEGIN
  SELECT * INTO v_lesson FROM "Lesson" l WHERE l.id = p_lesson_id;
  IF NOT FOUND OR v_user IS NULL THEN
    RETURN QUERY SELECT 'NOT_FOUND'::text, NULL::text, NULL::text, NULL::text, NULL::text, NULL::timestamptz, NULL::timestamptz,
      NULL::timestamptz, NULL::timestamptz, NULL::text, NULL::"LessonMode", NULL::text, NULL::bytea, NULL::integer;
    RETURN;
  END IF;
  -- Membership của người dùng trong lớp: ưu tiên bản còn hiệu lực, rồi mới nhất.
  SELECT m.* INTO v_member FROM "Membership" m JOIN "WorkspaceStudent" ws ON ws.id = m."studentId"
  WHERE m."classId" = v_lesson."classId" AND ws."userId" = v_user
  ORDER BY (m.status IN ('ACTIVE', 'PAUSED')) DESC, m."joinedAt" DESC LIMIT 1;
  -- Không lộ sự tồn tại của buổi nháp hoặc buổi ngoài khoảng hiệu lực.
  IF NOT FOUND OR v_lesson.status = 'DRAFT' OR v_lesson."publishedAt" IS NULL OR NOT EXISTS (
    SELECT 1 FROM m03_episode_window(v_member.id) w
    WHERE w."startAt" IS NOT NULL AND v_lesson."startsAt" >= w."startAt"
      AND (w."endAt" IS NULL OR v_lesson."startsAt" < w."endAt")) THEN
    RETURN QUERY SELECT 'NOT_FOUND'::text, NULL::text, NULL::text, NULL::text, NULL::text, NULL::timestamptz, NULL::timestamptz,
      NULL::timestamptz, NULL::timestamptz, NULL::text, NULL::"LessonMode", NULL::text, NULL::bytea, NULL::integer;
    RETURN;
  END IF;
  v_opens := v_lesson."startsAt" - make_interval(mins => LEAST(GREATEST(COALESCE(p_open_before, 15), 0), 60));
  v_closes := v_lesson."endsAt" + make_interval(mins => LEAST(GREATEST(COALESCE(p_close_after, 30), 0), 180));
  v_outcome := CASE
    WHEN NOT EXISTS (SELECT 1 FROM "User" u WHERE u.id = v_user AND u.status = 'ACTIVE') THEN 'ACCOUNT_INACTIVE'
    WHEN NOT EXISTS (SELECT 1 FROM "Workspace" w WHERE w.id = v_lesson."workspaceId" AND w.status = 'ACTIVE') THEN 'WORKSPACE_INACTIVE'
    WHEN NOT EXISTS (SELECT 1 FROM "Classroom" c WHERE c.id = v_lesson."classId" AND c.status = 'ACTIVE') THEN 'CLASS_INACTIVE'
    WHEN v_member.status <> 'ACTIVE' THEN 'MEMBERSHIP_INACTIVE'
    WHEN v_lesson.status <> 'SCHEDULED' THEN 'LESSON_INACTIVE'
    WHEN v_lesson.mode <> 'ONLINE' THEN 'IN_PERSON'
    WHEN v_now < v_opens THEN 'NOT_OPEN'
    WHEN v_now > v_closes THEN 'CLOSED'
    WHEN v_lesson."meetingUrlCipher" IS NULL THEN 'NO_LINK'
    ELSE 'ALLOWED' END;
  RETURN QUERY SELECT v_outcome, v_lesson.id, v_lesson."workspaceId", v_lesson."classId", v_member.id,
    v_lesson."startsAt", v_lesson."endsAt", v_opens, v_closes, v_lesson.timezone::text, v_lesson.mode, v_lesson.location::text,
    CASE WHEN v_outcome = 'ALLOWED' THEN v_lesson."meetingUrlCipher" END,
    CASE WHEN v_outcome = 'ALLOWED' THEN v_lesson."meetingUrlKeyVer" END;
END $$;

REVOKE ALL ON FUNCTION m03_status_at(text, timestamptz), m03_episode_window(text), app_my_membership_ids(),
  m03_member_ok(), m03_member_workspace(text), member_lessons(timestamptz, timestamptz),
  member_lesson_join(text, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION m03_status_at(text, timestamptz), m03_episode_window(text), app_my_membership_ids(),
  m03_member_ok(), m03_member_workspace(text), member_lessons(timestamptz, timestamptz),
  member_lesson_join(text, integer, integer) TO qllh_app;

-- --- RLS ---------------------------------------------------------------------
-- Ghi theo workspace: giáo viên chủ sở hữu và worker SYSTEM có workspace.
CREATE OR REPLACE FUNCTION m03_workspace_writer() RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT current_setting('app.workspace_id', true) <> ''
     AND current_setting('app.actor_role', true) IN ('TEACHER', 'SYSTEM')
$$;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['MembershipRequest','StudentNote','StudentTag','StudentTagLink','Recurrence','Lesson',
    'LessonPrivateNote','LessonRevision','LessonJoinEvent','Holiday','ReminderDispatch','AttendanceRoster','Attendance',
    'AttendancePrivateNote','AttendanceRevision','AttendanceDraft','AbsenceRequest','AbsenceRevision','AttendanceDispute'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
  END LOOP;
  -- Giáo viên + worker: đọc/ghi trong workspace.
  FOREACH t IN ARRAY ARRAY['MembershipRequest','StudentTag','StudentTagLink','Recurrence','Lesson','LessonRevision',
    'AttendanceRoster','Attendance','AttendanceRevision','AbsenceRequest','AbsenceRevision','AttendanceDispute'] LOOP
    EXECUTE format(
      'CREATE POLICY %I ON %I FOR ALL USING ("workspaceId" = current_setting(''app.workspace_id'', true) AND m03_workspace_writer()) WITH CHECK ("workspaceId" = current_setting(''app.workspace_id'', true) AND m03_workspace_writer())',
      lower(t) || '_workspace', t);
  END LOOP;
  -- Chỉ giáo viên (ghi chú riêng, nháp): không cho worker hay ngữ cảnh khác.
  FOREACH t IN ARRAY ARRAY['StudentNote','LessonPrivateNote','AttendancePrivateNote','AttendanceDraft'] LOOP
    EXECUTE format(
      'CREATE POLICY %I ON %I FOR ALL USING ("workspaceId" = current_setting(''app.workspace_id'', true) AND current_setting(''app.actor_role'', true) = ''TEACHER'') WITH CHECK ("workspaceId" = current_setting(''app.workspace_id'', true) AND current_setting(''app.actor_role'', true) = ''TEACHER'')',
      lower(t) || '_teacher', t);
  END LOOP;
  -- Học viên (STUDENT): chỉ đọc hàng thuộc membership của mình.
  FOREACH t IN ARRAY ARRAY['MembershipRequest','AttendanceRoster','AbsenceRequest'] LOOP
    EXECUTE format(
      'CREATE POLICY %I ON %I FOR SELECT USING (current_setting(''app.actor_role'', true) IN (''STUDENT'', ''MEMBER'') AND "membershipId" IN (SELECT app_my_membership_ids()))',
      lower(t) || '_student_read', t);
  END LOOP;
END $$;

CREATE POLICY "attendance_student_read" ON "Attendance" FOR SELECT
USING (current_setting('app.actor_role', true) IN ('STUDENT', 'MEMBER') AND "rosterId" IN (
  SELECT r.id FROM "AttendanceRoster" r WHERE r."membershipId" IN (SELECT app_my_membership_ids())));
CREATE POLICY "attendance_revision_student_read" ON "AttendanceRevision" FOR SELECT
USING (current_setting('app.actor_role', true) IN ('STUDENT', 'MEMBER') AND "attendanceId" IN (SELECT a.id FROM "Attendance" a));
CREATE POLICY "absence_revision_student_read" ON "AbsenceRevision" FOR SELECT
USING (current_setting('app.actor_role', true) IN ('STUDENT', 'MEMBER') AND "requestId" IN (SELECT a.id FROM "AbsenceRequest" a));
CREATE POLICY "dispute_student_read" ON "AttendanceDispute" FOR SELECT
USING (current_setting('app.actor_role', true) IN ('STUDENT', 'MEMBER') AND "attendanceId" IN (SELECT a.id FROM "Attendance" a));

-- Ngữ cảnh MEMBER: ghi đúng membership đã xác minh (m03_member_ok) trong workspace.
CREATE POLICY "absence_member_insert" ON "AbsenceRequest" FOR INSERT
WITH CHECK (m03_member_ok() AND "workspaceId" = current_setting('app.workspace_id', true)
  AND "membershipId" = current_setting('app.membership_id', true) AND "source" = 'STUDENT');
CREATE POLICY "absence_member_update" ON "AbsenceRequest" FOR UPDATE
USING (m03_member_ok() AND "membershipId" = current_setting('app.membership_id', true))
WITH CHECK (m03_member_ok() AND "membershipId" = current_setting('app.membership_id', true));
CREATE POLICY "absence_revision_member_insert" ON "AbsenceRevision" FOR INSERT
WITH CHECK (m03_member_ok() AND "workspaceId" = current_setting('app.workspace_id', true) AND "requestId" IN (
  SELECT a.id FROM "AbsenceRequest" a WHERE a."membershipId" = current_setting('app.membership_id', true)));
CREATE POLICY "membership_request_member_insert" ON "MembershipRequest" FOR INSERT
WITH CHECK (m03_member_ok() AND "workspaceId" = current_setting('app.workspace_id', true)
  AND "membershipId" = current_setting('app.membership_id', true) AND "status" = 'PENDING');
CREATE POLICY "membership_request_member_update" ON "MembershipRequest" FOR UPDATE
USING (m03_member_ok() AND "membershipId" = current_setting('app.membership_id', true))
WITH CHECK (m03_member_ok() AND "membershipId" = current_setting('app.membership_id', true) AND "status" IN ('PENDING', 'WITHDRAWN'));
CREATE POLICY "dispute_member_insert" ON "AttendanceDispute" FOR INSERT
WITH CHECK (m03_member_ok() AND "workspaceId" = current_setting('app.workspace_id', true) AND "status" = 'OPEN' AND "attendanceId" IN (
  SELECT a.id FROM "Attendance" a JOIN "AttendanceRoster" r ON r.id = a."rosterId"
  WHERE r."membershipId" = current_setting('app.membership_id', true)));
CREATE POLICY "dispute_member_update" ON "AttendanceDispute" FOR UPDATE
USING (m03_member_ok() AND "attendanceId" IN (
  SELECT a.id FROM "Attendance" a JOIN "AttendanceRoster" r ON r.id = a."rosterId"
  WHERE r."membershipId" = current_setting('app.membership_id', true)))
WITH CHECK (m03_member_ok() AND "status" IN ('OPEN', 'WITHDRAWN'));
CREATE POLICY "join_event_member_insert" ON "LessonJoinEvent" FOR INSERT
WITH CHECK (m03_member_ok() AND "workspaceId" = current_setting('app.workspace_id', true)
  AND "membershipId" = current_setting('app.membership_id', true));
-- INSERT … RETURNING cần thấy lại hàng vừa ghi.
CREATE POLICY "join_event_member_read" ON "LessonJoinEvent" FOR SELECT
USING (m03_member_ok() AND "membershipId" = current_setting('app.membership_id', true));
CREATE POLICY "join_event_teacher_read" ON "LessonJoinEvent" FOR SELECT
USING ("workspaceId" = current_setting('app.workspace_id', true) AND m03_workspace_writer());
CREATE POLICY "join_event_system_cleanup" ON "LessonJoinEvent" FOR DELETE
USING (current_setting('app.actor_role', true) = 'SYSTEM');
CREATE POLICY "code_counter_member_bv" ON "CodeCounter" FOR ALL
USING (m03_member_ok() AND "workspaceId" = current_setting('app.workspace_id', true) AND "series" = 'BV')
WITH CHECK (m03_member_ok() AND "workspaceId" = current_setting('app.workspace_id', true) AND "series" = 'BV');
-- MEMBER đọc trạng thái cần kiểm tra (membership, lớp, workspace) của chính mình.
CREATE POLICY "membership_member_read" ON "Membership" FOR SELECT
USING (m03_member_ok() AND id = current_setting('app.membership_id', true));
CREATE POLICY "classroom_member_read" ON "Classroom" FOR SELECT
USING (m03_member_ok() AND id IN (SELECT m."classId" FROM "Membership" m WHERE m.id = current_setting('app.membership_id', true)));
CREATE POLICY "workspace_member_read" ON "Workspace" FOR SELECT
USING (m03_member_ok() AND id = current_setting('app.workspace_id', true));

-- Nhắc lịch: chỉ worker SYSTEM có workspace.
CREATE POLICY "reminder_system" ON "ReminderDispatch" FOR ALL
USING (current_setting('app.actor_role', true) = 'SYSTEM' AND "workspaceId" = current_setting('app.workspace_id', true))
WITH CHECK (current_setting('app.actor_role', true) = 'SYSTEM' AND "workspaceId" = current_setting('app.workspace_id', true));
-- Sweeper quét xuyên workspace: chỉ đọc buổi (lọc theo status/startsAt).
CREATE POLICY "lesson_system_scan" ON "Lesson" FOR SELECT
USING (current_setting('app.actor_role', true) = 'SYSTEM' AND current_setting('app.workspace_id', true) = '');

-- Ngày nghỉ: hệ thống (workspaceId null) do Admin ghi; giáo viên đọc hệ thống +
-- ghi của workspace mình (Q08).
CREATE POLICY "holiday_read" ON "Holiday" FOR SELECT
USING ("workspaceId" IS NULL OR ("workspaceId" = current_setting('app.workspace_id', true) AND m03_workspace_writer())
  OR current_setting('app.actor_role', true) = 'ADMIN');
CREATE POLICY "holiday_teacher_write" ON "Holiday" FOR ALL
USING ("workspaceId" = current_setting('app.workspace_id', true) AND current_setting('app.actor_role', true) = 'TEACHER')
WITH CHECK ("workspaceId" = current_setting('app.workspace_id', true) AND current_setting('app.actor_role', true) = 'TEACHER');
CREATE POLICY "holiday_admin_write" ON "Holiday" FOR ALL
USING ("workspaceId" IS NULL AND current_setting('app.actor_role', true) = 'ADMIN')
WITH CHECK ("workspaceId" IS NULL AND current_setting('app.actor_role', true) = 'ADMIN');

-- --- GRANT -------------------------------------------------------------------
GRANT SELECT, INSERT, UPDATE, DELETE ON
  "MembershipRequest", "StudentNote", "StudentTag", "StudentTagLink", "Recurrence", "Lesson",
  "LessonPrivateNote", "Holiday", "AttendanceRoster", "Attendance", "AttendancePrivateNote",
  "AttendanceDraft", "AbsenceRequest", "AttendanceDispute"
TO qllh_app;
-- Append-only (dọn LessonJoinEvent sau 180 ngày: DELETE cho worker).
GRANT SELECT, INSERT ON "LessonRevision", "AttendanceRevision", "AbsenceRevision", "ReminderDispatch" TO qllh_app;
GRANT SELECT, INSERT, DELETE ON "LessonJoinEvent" TO qllh_app;
-- MembershipChange vẫn append-only; riêng hai cột vô hiệu được UPDATE (một lần).
GRANT UPDATE ("voidedAt", "voidReason") ON "MembershipChange" TO qllh_app;
