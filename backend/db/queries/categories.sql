-- name: ListActiveCategoriesForUser :many
SELECT id, user_id, name, category_type, is_default, is_archived, created_at, updated_at
FROM categories
WHERE is_archived = false
  AND (user_id IS NULL OR user_id = $1)
ORDER BY category_type, is_default DESC, name ASC;
