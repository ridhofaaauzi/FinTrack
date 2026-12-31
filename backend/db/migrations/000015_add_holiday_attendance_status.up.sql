ALTER TABLE work_logs
    DROP CONSTRAINT IF EXISTS ck_work_logs_attendance_status;

ALTER TABLE work_logs
    ADD CONSTRAINT ck_work_logs_attendance_status
    CHECK (attendance_status IN ('full', 'half', 'absent', 'holiday'));
