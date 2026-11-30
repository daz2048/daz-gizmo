# Translation glossary

Use these terms in every namespace so the app sounds the same everywhere. English is the source; the other five languages are drafts
until a native speaker has reviewed them (see `LANGUAGES[].reviewed` in `languages.ts`).

## Voice

| Language | How the app addresses the reader           |
| -------- | ------------------------------------------ |
| fr       | vous (formal), "votre / vos"               |
| pl       | informal "ty": "Twoje fiszki", "zachowasz" |
| es       | informal "tú": "tus tarjetas", "mantienes" |
| de       | informal "du": "deine Karten", "du kannst" |
| uk       | polite "ви": "ваші картки", "ви можете"    |

Avoid gendered forms when talking to the reader (Polish and Ukrainian past tense): rephrase with an impersonal or present form.

## Never translate

Julia Studyfox, Studyfox, Gizmo, Anki, file extensions, Markdown and LaTeX syntax, keyboard key names that are printed on keyboards in
English (Enter, Esc, Space), and anything the user typed.

## Terms

| English                    | fr                                   | pl                                   | es                                | de                              | uk                             |
| -------------------------- | ------------------------------------ | ------------------------------------ | --------------------------------- | ------------------------------- | ------------------------------ |
| deck                       | paquet                               | talia                                | mazo                              | Stapel                          | колода                         |
| card (flashcard)           | carte                                | fiszka                               | tarjeta                           | Karte                           | картка                         |
| folder                     | dossier                              | folder                               | carpeta                           | Ordner                          | тека                           |
| study (action)             | Étudier                              | Ucz się                              | Estudiar                          | Lernen                          | Вчитися                        |
| review (repeat a card)     | révision                             | powtórka                             | repaso                            | Wiederholung                    | повторення                     |
| due                        | à réviser                            | do powtórki                          | pendiente                         | fällig                          | до повторення                  |
| day streak                 | série de jours                       | seria dni                            | racha de días                     | Serie (Tage in Folge)           | серія днів                     |
| Again / Hard / Good / Easy | À revoir / Difficile / Bien / Facile | Jeszcze raz / Trudne / Dobre / Łatwe | Otra vez / Difícil / Bien / Fácil | Nochmal / Schwer / Gut / Leicht | Ще раз / Важко / Добре / Легко |
| backup                     | sauvegarde                           | kopia zapasowa                       | copia de seguridad                | Sicherung                       | резервна копія                 |
| restore                    | restaurer                            | przywrócić                           | restaurar                         | wiederherstellen                | відновити                      |
| import / export            | importer / exporter                  | importować / eksportować             | importar / exportar               | importieren / exportieren       | імпортувати / експортувати     |
| settings                   | Paramètres                           | Ustawienia                           | Ajustes                           | Einstellungen                   | Налаштування                   |
| theme (light/dark)         | thème                                | motyw                                | tema                              | Design                          | тема                           |
| mascot                     | mascotte                             | maskotka                             | mascota                           | Maskottchen                     | талісман                       |
| public decks               | paquets publics                      | publiczne talie                      | mazos públicos                    | Öffentliche Stapel              | публічні колоди                |
| fill in the blanks         | texte à trous                        | uzupełnianie luk                     | rellenar huecos                   | Lückentext                      | заповнення пропусків           |
| search                     | recherche                            | wyszukiwanie                         | búsqueda                          | Suche                           | пошук                          |
| delete                     | supprimer                            | usunąć                               | eliminar                          | löschen                         | видалити                       |
| cancel                     | Annuler                              | Anuluj                               | Cancelar                          | Abbrechen                       | Скасувати                      |
| save                       | Enregistrer                          | Zapisz                               | Guardar                           | Speichern                       | Зберегти                       |

## Plural forms

i18next picks the form with `Intl.PluralRules`, so a key with `count` needs these suffixes:

| Language | Suffixes                          |
| -------- | --------------------------------- |
| en, de   | `_one`, `_other`                  |
| fr, es   | `_one`, `_many`, `_other`         |
| pl, uk   | `_one`, `_few`, `_many`, `_other` |

`_many` in French and Spanish is for millions ("1 million de cartes"), so it is the "de" form; `_other` covers the rest.
