# Shared interface theme

All full application pages should extend `base2.html` (or its `base.html` compatibility bridge). Reusable AJAX and modal fragments remain fragments so they can be inserted into that shell. The shell loads the vendor styles, `ounissi_v2.css`, `ounissi_refined.css`, and finally `ounissi_theme.css`; page-specific styles such as `schedule_planning.css` can then use the same variables.

## Adding presentation

- Keep presentation in shared or feature stylesheets, rather than template `<style>` blocks or element `style` attributes. Use classes for visual states and HTML attributes such as `hidden` for visibility. Runtime dialog display changes are still managed by their scripts.
- Use the `--ui-*` tokens for surfaces, text, borders and semantic success, warning, danger and information colors. `ounissi_theme.css` supplies light and dark values and maps the existing W3/Bootstrap status classes to the same palette. Do not remove the W3 status classes from attendance rows: bulk validation uses `w3-pale-red` to count warnings.
- Use primary buttons for the main action, secondary buttons for cancel/back actions and danger buttons for destructive actions. Keep messages in the shared shell rather than rendering them a second time in a page.
- Include `includes/progress.html` with `value` and an optional `label` for task progress. The native bar clamps its visual fill to 0–100, but the visible and accessible text retains the actual rate (including values above 100); a null value displays zero. It works without JavaScript.
- Tables may be wrapped in `.table-scroll-shell` by the shared JavaScript. Keep wide tables scrollable rather than shrinking their contents; the relative positioning of scroll containers also contains visually hidden labels at narrow widths. Reusable fragments that already own a scroll container should retain it.
- Keep dialog `aria-hidden` in sync with its visible state. Theme styles apply to the task dialog even when it is moved directly under the document body.

## Checks and deployment

Run `python manage.py test` and `npm run test:js` (after `npm ci`). Presentation tests compile the templates, check the semantic palette and progress output, and cover attendance and dialog state updates. Check representative pages in both themes and at mobile widths after visual changes.

Publish the changed CSS and JavaScript with `python manage.py collectstatic` when deploying. This theme change does not require a database migration.
