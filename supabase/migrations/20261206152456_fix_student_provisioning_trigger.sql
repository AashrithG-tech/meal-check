BEGIN;

-- Remove the INSERT-only trigger.

DROP TRIGGER IF EXISTS
    provision_mealcheck_student_profile
ON auth.users;


-- Process newly inserted Auth accounts.

CREATE TRIGGER provision_mealcheck_student_profile

    AFTER INSERT ON auth.users

    FOR EACH ROW

    WHEN (
        NEW.raw_app_meta_data
            -> 'mealcheck_provisioning' IS NOT NULL
        )

    EXECUTE FUNCTION
        public.provision_student_profile();


-- Also process provisioning metadata added
-- after the initial Auth account insertion.

CREATE TRIGGER provision_mealcheck_student_metadata

    AFTER UPDATE OF raw_app_meta_data ON auth.users

    FOR EACH ROW

    WHEN (
        OLD.raw_app_meta_data
            -> 'mealcheck_provisioning' IS NULL

            AND

        NEW.raw_app_meta_data
            -> 'mealcheck_provisioning' IS NOT NULL
        )

    EXECUTE FUNCTION
        public.provision_student_profile();


COMMIT;