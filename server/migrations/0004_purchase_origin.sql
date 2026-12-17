-- NULL means this row predates provider evidence. Never assume it was live.
ALTER TABLE purchases ADD COLUMN is_test INTEGER CHECK (is_test IN (0, 1));
