-- Baustellenadresse getrennt von der Kundenadresse, mit Geokodierung
ALTER TABLE projects RENAME COLUMN address TO customer_address;
ALTER TABLE projects ADD COLUMN site_address text;
ALTER TABLE projects ADD COLUMN site_address_manual boolean NOT NULL DEFAULT false;
ALTER TABLE projects ADD COLUMN coords_manual boolean NOT NULL DEFAULT false;
ALTER TABLE projects ADD COLUMN geocoded_address text;
ALTER TABLE projects ADD COLUMN geocode_status text;
UPDATE projects SET site_address = customer_address;
