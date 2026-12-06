-- Prompt injection, ADR 0016 rule 7: recipe text that people can type follows the same rule as
-- Gemini's cleaned output: no links, markup or hidden characters. The app refuses such text with
-- a message (isPlainText in supabase/functions/_shared/recipeOutput.ts); these constraints
-- make the database refuse it too, whichever way it is written (save_recipe_edit, copies,
-- set_cookbook_source, set_food_photo_dish, or the Edge Functions).
--
-- The pattern matches what isPlainText refuses (keep the two in step):
--   https?://   www.   javascript: / vbscript: / data: followed by a non-space
--   < followed by a letter, / or ! (a tag or comment; "< 5 minutes" is fine)
--   control characters, zero-width space, text-direction marks and overrides, byte-order mark
--
-- NOT VALID: existing rows are not checked (they came from parse-recipe or the app before this
-- rule); every new or changed row is. Once preview and production show no old row breaks the
-- rule, a later migration can VALIDATE the constraints.

ALTER TABLE public.recipes
  ADD CONSTRAINT recipes_name_plain CHECK (
    name !~* 'https?://|\mwww\.|\m(javascript|vbscript|data):[^[:space:]]|<[a-z/!]|[\u0001-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f​‎‏‪-‮⁦-⁩﻿]'
  ) NOT VALID,
  ADD CONSTRAINT recipes_cookbook_title_plain CHECK (
    cookbook_title !~* 'https?://|\mwww\.|\m(javascript|vbscript|data):[^[:space:]]|<[a-z/!]|[\u0001-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f​‎‏‪-‮⁦-⁩﻿]'
  ) NOT VALID;

ALTER TABLE public.ingredients
  ADD CONSTRAINT ingredients_text_plain CHECK (
    concat_ws(' ', name, canonical_name, unit, preparation)
      !~* 'https?://|\mwww\.|\m(javascript|vbscript|data):[^[:space:]]|<[a-z/!]|[\u0001-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f​‎‏‪-‮⁦-⁩﻿]'
  ) NOT VALID;

ALTER TABLE public.food_photos
  ADD CONSTRAINT food_photos_dish_plain CHECK (
    concat_ws(' ', dish_name, dish_cuisine, dish_country)
      !~* 'https?://|\mwww\.|\m(javascript|vbscript|data):[^[:space:]]|<[a-z/!]|[\u0001-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f​‎‏‪-‮⁦-⁩﻿]'
  ) NOT VALID;

-- Rollback (run manually, then `supabase migration repair --status reverted 20261206000006`):
-- ALTER TABLE public.food_photos DROP CONSTRAINT food_photos_dish_plain;
-- ALTER TABLE public.ingredients DROP CONSTRAINT ingredients_text_plain;
-- ALTER TABLE public.recipes DROP CONSTRAINT recipes_cookbook_title_plain, DROP CONSTRAINT recipes_name_plain;
