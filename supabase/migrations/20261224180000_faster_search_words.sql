-- The same answers from the two word helpers of the search, several times faster.
--
-- They run once or more for every event a search reads, and nested three SQL functions
-- that each switch search_path. That was most of the time a lead or an admin waited.
-- Now each is one plpgsql function: normalize the text once, then look for each word.
--
-- Unchanged: gershayim and geresh are dropped, case is ignored, and a word of 4 or more
-- letters that starts with one of ב ה ו כ ל מ ש also matches without that letter
-- (smart_search_word_variants). A word that is only gershayim matches nothing.
--
-- Re-runnable, and in the deploy list AFTER 20261101120000_admin_smart_search.sql, which
-- puts the old versions back on every run.

create or replace function public.smart_search_all_words_in(p_value text, p_words text[])
returns boolean
language plpgsql
immutable
set search_path = public
as $$
declare
  v_value constant text := translate(lower(coalesce(p_value, '')), '״"׳''', '');
  v_word text;
begin
  foreach v_word in array coalesce(p_words, '{}') loop
    v_word := translate(lower(coalesce(v_word, '')), '״"׳''', '');
    if v_word = '' then
      return false;
    end if;
    if strpos(v_value, v_word) = 0
      and not (
        char_length(v_word) >= 4
        and v_word ~ '^[בהוכלמש]'
        and strpos(v_value, substr(v_word, 2)) > 0
      ) then
      return false;
    end if;
  end loop;
  return true;
end;
$$;

create or replace function public.smart_search_word_in(p_value text, p_word text)
returns boolean
language plpgsql
immutable
set search_path = public
as $$
begin
  return public.smart_search_all_words_in(p_value, array[p_word]);
end;
$$;
