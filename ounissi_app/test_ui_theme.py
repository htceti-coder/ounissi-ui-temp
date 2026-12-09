"""Presentation contracts shared by full pages and reusable fragments."""

import re
from datetime import time
from decimal import Decimal
from pathlib import Path
from types import SimpleNamespace

from django.conf import settings
from django.contrib.auth import get_user_model
from django.contrib.auth.models import AnonymousUser
from django.contrib.messages import constants as message_levels
from django.contrib.messages.storage.base import Message
from django.forms import Form
from django.template.loader import get_template, render_to_string
from django.test import RequestFactory, SimpleTestCase, TestCase
from django.urls import reverse
from django.utils import timezone, translation

from accounts.models import Employee, Rank
from .models import Schedule, ScheduleItem, Task, Timesheet


class SharedThemeTests(SimpleTestCase):
    def test_templates_compile_and_keep_presentation_in_stylesheets(self):
        template_root = Path(settings.BASE_DIR) / 'templates'
        inline_style = re.compile(r'<style\b|\sstyle\s*=', re.IGNORECASE)
        for path in sorted(template_root.rglob('*.html')):
            name = path.relative_to(template_root).as_posix()
            with self.subTest(template=name):
                get_template(name)
                self.assertIsNone(inline_style.search(path.read_text(encoding='utf-8')))

    def test_legacy_full_pages_use_one_shared_shell_and_theme(self):
        request = RequestFactory().get('/')
        request.user = AnonymousUser()
        context = {
            'form': Form(),
            'timesheet': SimpleNamespace(employee='Test', date='2026-01-01'),
            'salary_item': SimpleNamespace(name='Test', item_type='G'),
            'schedule': SimpleNamespace(schedule_name='Test'),
        }
        names = (
            'salary/salary_item_create.html', 'salary/salary_item_delete.html',
            'salary/salary_item_update.html', 'schedule/schedule_item_update.html',
            'schedule/schedule_items_for_schedule.html', 'timesheet/timesheet_create.html',
            'timesheet/timesheet_delete.html', 'timesheet/update_timesheet.html',
            'timesheet/timesheet_update.html', 'timesheet/timesheet_import.html',
        )
        for name in names:
            with self.subTest(template=name):
                html = render_to_string(name, context, request=request)
                self.assertEqual(html.lower().count('<!doctype html>'), 1)
                self.assertIn('data-app-shell="ounissi-v2"', html)
                self.assertIn('css/ounissi_theme.css', html)
        for name in ('salary/salary_item_delete.html', 'timesheet/timesheet_delete.html'):
            with self.subTest(delete_template=name):
                html = render_to_string(name, context, request=request)
                self.assertIn('class="btn btn-danger"', html)

    def test_schedule_select_links_to_the_existing_route(self):
        request = RequestFactory().get('/')
        request.user = AnonymousUser()
        schedule = SimpleNamespace(pk=42, schedule_name='Matin')
        html = render_to_string('schedule/schedule_select.html', {'schedules': [schedule]}, request=request)
        self.assertIn('href="' + reverse('schedule_items', args=[42]) + '"', html)

    def test_shell_displays_a_message_only_once_on_personal_and_leave_pages(self):
        request = RequestFactory().get('/')
        request.user = AnonymousUser()
        context = {'messages': [Message(message_levels.SUCCESS, 'A unique test message')]}
        for name in ('portal/my_timesheet.html', 'timesheet/manage_leaves.html'):
            with self.subTest(template=name):
                html = render_to_string(name, context, request=request)
                self.assertEqual(html.count('A unique test message'), 1)
                self.assertIn('app-alert--success', html)

    def test_semantic_palette_keeps_readable_text_in_both_themes(self):
        """Token pairs used by alerts, badges and attendance rows meet 4.5:1."""
        root = Path(settings.BASE_DIR) / 'static/css'

        def tokens(filename, selector):
            css = (root / filename).read_text(encoding='utf-8')
            rule = re.search(re.escape(selector) + r'\s*\{([^}]*)\}', css)
            self.assertIsNotNone(rule, f'{selector} missing in {filename}')
            return dict(re.findall(r'(--[\w-]+)\s*:\s*(#[\da-fA-F]{3,8})\s*;', rule.group(1)))

        def luminance(hex_color):
            value = hex_color.lstrip('#')
            if len(value) == 3:
                value = ''.join(char * 2 for char in value)
            self.assertEqual(len(value), 6, 'Palette contrast tests expect opaque hex colors')
            rgb = [int(value[index:index + 2], 16) / 255 for index in (0, 2, 4)]
            linear = [c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4 for c in rgb]
            return .2126 * linear[0] + .7152 * linear[1] + .0722 * linear[2]

        def contrast(first, second):
            low, high = sorted((luminance(first), luminance(second)))
            return (high + .05) / (low + .05)

        defaults = {**tokens('ounissi_refined.css', ':root'), **tokens('ounissi_theme.css', ':root')}
        for mode in ('light', 'dark'):
            palette = dict(defaults)
            if mode == 'dark':
                for filename in ('ounissi_refined.css', 'ounissi_theme.css'):
                    palette.update(tokens(filename, 'html[data-theme="dark"]'))
            pairs = [('--ui-text', '--ui-surface'), ('--ui-muted', '--ui-surface'),
                     ('--ui-action-on-solid', '--ui-action-primary'),
                     ('--ui-action-on-solid', '--ui-action-danger')]
            for kind in ('success', 'warning', 'danger', 'info'):
                pairs.extend([(f'--ui-{kind}-text', f'--ui-{kind}-bg'),
                              ('--ui-text', f'--ui-{kind}-bg'),
                              (f'--ui-{kind}-text', '--ui-surface')])
            for foreground, background in pairs:
                with self.subTest(mode=mode, foreground=foreground, background=background):
                    self.assertGreaterEqual(contrast(palette[foreground], palette[background]), 4.5)
            with self.subTest(mode=mode, component='progress fill'):
                self.assertGreaterEqual(contrast(palette['--ui-progress-fill'], palette['--ui-border']), 3)


class ProgressPresentationTests(SimpleTestCase):
    def test_raw_progress_is_visible_and_accessible_without_javascript(self):
        for value, expected in ((None, '0'), (0, '0'), (-20, '-20'), (140, '140')):
            with self.subTest(value=value):
                html = render_to_string('includes/progress.html', {'value': value, 'label': 'Tâche <A>'})
                self.assertIn(f'value="{expected}" max="100"', html)
                self.assertIn(f'aria-valuetext="{expected} %"', html)
                self.assertIn(f'>{expected} %</span>', html)
                self.assertIn('aria-label="Progression : Tâche &lt;A&gt;"', html)
                self.assertNotIn('style=', html)
                self.assertNotIn('<A>', html)

    def test_progress_value_is_unlocalized_but_visible_text_is_localized(self):
        with translation.override('fr'):
            html = render_to_string('includes/progress.html', {'value': Decimal('12.5')})
        self.assertIn('value="12.5"', html)
        self.assertIn('aria-valuetext="12,5 %"', html)
        self.assertIn('>12,5 %</span>', html)


class StyledRoutedPagesTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.user = get_user_model().objects.create_user(username='theme-user', password='test')
        rank = Rank.objects.create(value=1, label='Employé')
        employee = Employee.objects.create(user=cls.user, first_name='Test', rank=rank)
        schedule = Schedule.objects.create(date=timezone.localdate(), start_time=time(8), end_time=time(14))
        task = Task.objects.create(task_name='Contrôle', responsibility_level=rank)
        cls.item = ScheduleItem.objects.create(schedule=schedule, task=task, employee=employee, progression_rate=25)
        cls.timesheet = Timesheet.objects.create(employee=employee, date=timezone.localdate())
        cls.schedule = schedule

    def setUp(self):
        self.client.force_login(self.user)

    def test_invalid_edit_forms_keep_the_shared_shell_without_saving(self):
        for name, pk in (('scheduleItem_update', self.item.pk), ('update_timesheet', self.timesheet.pk)):
            with self.subTest(route=name):
                response = self.client.post(reverse(name, args=[pk]), {})
                self.assertEqual(response.status_code, 200)
                self.assertContains(response, 'data-app-shell="ounissi-v2"')
                self.assertContains(response, 'css/ounissi_theme.css')
                self.assertContains(response, 'name="csrfmiddlewaretoken"')
        self.item.refresh_from_db()
        self.assertEqual(self.item.progression_rate, 25)
        self.timesheet.refresh_from_db()
        self.assertFalse(self.timesheet.is_confirmed)

    def test_schedule_list_detail_has_the_shared_shell(self):
        response = self.client.get(reverse('schedule_items', args=[self.schedule.pk]))
        self.assertContains(response, 'data-app-shell="ounissi-v2"')
        self.assertContains(response, 'css/ounissi_theme.css')
