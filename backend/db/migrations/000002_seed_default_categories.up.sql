-- Seed default system categories from PRD Section 4.5

INSERT INTO categories (user_id, name, category_type, is_default, is_archived) VALUES
    -- Default expense categories
    (NULL, 'Food & Beverage', 'expense', true, false),
    (NULL, 'Transportation', 'expense', true, false),
    (NULL, 'Shopping', 'expense', true, false),
    (NULL, 'Bills', 'expense', true, false),
    (NULL, 'Entertainment', 'expense', true, false),
    (NULL, 'Health', 'expense', true, false),
    (NULL, 'Personal', 'expense', true, false),
    (NULL, 'Family', 'expense', true, false),
    (NULL, 'Other', 'expense', true, false),
    -- Default income categories
    (NULL, 'Salary', 'income', true, false),
    (NULL, 'Freelance', 'income', true, false),
    (NULL, 'Business', 'income', true, false),
    (NULL, 'Bonus', 'income', true, false),
    (NULL, 'Other', 'income', true, false);
