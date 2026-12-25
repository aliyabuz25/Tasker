package az.octotech.tasker;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.view.View;
import android.widget.RemoteViews;
import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.time.format.TextStyle;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** The month on the home screen with a dot on every busy day; next to it the tasks of today or of the tapped day. */
public class TodayWidget extends AppWidgetProvider {
    private static final String DONE = "az.octotech.tasker.DONE", PICK = "az.octotech.tasker.PICK";
    private static final long PICK_STAYS = 300_000;   // then it is today again
    private static final ZoneId BAKU = ZoneId.of("Asia/Baku");   // Tasker keeps every time in Baku
    private static final int[] ROW = { R.id.row1, R.id.row2, R.id.row3, R.id.row4 }, TICK = { R.id.tick1, R.id.tick2, R.id.tick3, R.id.tick4 },
        TITLE = { R.id.title1, R.id.title2, R.id.title3, R.id.title4 }, TIME = { R.id.time1, R.id.time2, R.id.time3, R.id.time4 };

    static void drawAll(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        int[] ids = m.getAppWidgetIds(new ComponentName(c, TodayWidget.class));
        if (ids.length > 0) m.updateAppWidget(ids, draw(c));
    }

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        drawAll(c);
        later(() -> { fresh(c); drawAll(c); });
    }

    @Override
    public void onReceive(Context c, Intent i) {
        super.onReceive(c, i);
        if (PICK.equals(i.getAction())) {
            Shared.store(c).edit().putLong("pick", i.getLongExtra("day", 0)).putLong("picked_at", System.currentTimeMillis()).apply();
            drawAll(c);
            return;
        }
        String id = i.getStringExtra("id");
        if (!DONE.equals(i.getAction()) || id == null) return;
        later(() -> {
            try {
                Shared.call(c, "POST", "/tasks/" + Uri.encode(id) + "/complete", "{}");
                fresh(c);
            } catch (Exception ignored) { /* no network: the task stays in the list */ }
            drawAll(c);
        });
    }

    private void later(Runnable work) {
        PendingResult r = goAsync();
        new Thread(() -> { try { work.run(); } finally { r.finish(); } }).start();
    }

    /** The tasks from the server; without a network the ones the app saw last stay. */
    private static void fresh(Context c) {
        try {
            JSONObject seen = new JSONObject(Shared.store(c).getString("widget", ""));
            JSONArray rows = new JSONArray(Shared.call(c, "GET", "/tasks", null)), open = new JSONArray();
            for (int i = 0; i < rows.length(); i++) if (Arrays.asList("todo", "in_progress", "review").contains(rows.getJSONObject(i).optString("status"))) open.put(rows.getJSONObject(i));
            Shared.store(c).edit().putString("widget", seen.put("tasks", open).toString()).apply();
        } catch (Exception ignored) { /* signed out or no network */ }
    }

    private static PendingIntent link(Context c, String to) {
        return PendingIntent.getActivity(c, to.hashCode(), new Intent(Intent.ACTION_VIEW, Uri.parse("tasker://" + to), c, MainActivity.class), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static PendingIntent pick(Context c, LocalDate d, String from) {
        return PendingIntent.getBroadcast(c, 0, new Intent(PICK, Uri.parse("tasker://pick/" + from + "/" + d), c, TodayWidget.class).putExtra("day", d.toEpochDay()), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** A name the app sent in its own language, otherwise the one the phone has. */
    private static String name(JSONObject seen, String list, int i, String fallback) {
        JSONArray a = seen.optJSONArray(list);
        String s = a == null ? "" : a.optString(i);
        if (s.isEmpty()) s = fallback;
        return s.isEmpty() ? s : s.substring(0, 1).toUpperCase(Locale.ROOT) + s.substring(1);
    }

    /** The weeks of the month, Monday first: today is filled, the tapped day has a ring. */
    private static void drawMonth(Context c, RemoteViews v, JSONObject seen, List<Job> jobs, LocalDate today, LocalDate shown) {
        String app = c.getPackageName();
        LocalDate first = shown.withDayOfMonth(1), start = first.minusDays(first.getDayOfWeek().getValue() - 1);
        v.setTextViewText(R.id.month, name(seen, "months", shown.getMonthValue() - 1, shown.getMonth().getDisplayName(TextStyle.FULL_STANDALONE, Locale.getDefault())));
        LocalDate back = first.minusMonths(1), next = first.plusMonths(1);
        v.setOnClickPendingIntent(R.id.before, pick(c, YearMonth.from(back).equals(YearMonth.from(today)) ? today : back, "before"));
        v.setOnClickPendingIntent(R.id.after, pick(c, YearMonth.from(next).equals(YearMonth.from(today)) ? today : next, "after"));
        v.removeAllViews(R.id.month_grid);
        RemoteViews names = new RemoteViews(app, R.layout.widget_week);
        for (int i = 0; i < 7; i++) {
            RemoteViews n = new RemoteViews(app, R.layout.widget_name);
            n.setTextViewText(R.id.name, name(seen, "week", i, DayOfWeek.of(i + 1).getDisplayName(TextStyle.SHORT_STANDALONE, Locale.getDefault())));
            names.addView(R.id.week, n);
        }
        v.addView(R.id.month_grid, names);
        for (LocalDate monday = start; !monday.isAfter(first.plusMonths(1).minusDays(1)); monday = monday.plusWeeks(1)) {
            RemoteViews week = new RemoteViews(app, R.layout.widget_week);
            for (int i = 0; i < 7; i++) {
                LocalDate d = monday.plusDays(i);
                boolean now = d.equals(today), busy = false, late = false;
                for (Job j : jobs) if (j.due.toLocalDate().equals(d)) { busy = true; late |= j.late(today); }
                RemoteViews cell = new RemoteViews(app, R.layout.widget_day);
                cell.setTextViewText(R.id.number, String.valueOf(d.getDayOfMonth()));
                cell.setTextColor(R.id.number, now ? 0xFFFFFFFF : c.getColor(YearMonth.from(d).equals(YearMonth.from(shown)) ? R.color.widget_ink : R.color.widget_faint));
                cell.setImageViewResource(R.id.dot, now ? R.drawable.widget_dot_today : late ? R.drawable.widget_dot_late : R.drawable.widget_dot);
                cell.setViewVisibility(R.id.dot, busy ? View.VISIBLE : View.INVISIBLE);
                if (now) cell.setInt(R.id.cell, "setBackgroundResource", R.drawable.widget_day_now);
                else if (d.equals(shown)) cell.setInt(R.id.cell, "setBackgroundResource", R.drawable.widget_day_picked);
                cell.setOnClickPendingIntent(R.id.cell, pick(c, d, "day"));
                week.addView(R.id.week, cell);
            }
            v.addView(R.id.month_grid, week);
        }
    }

    private static class Job { 
        String id, title; ZonedDateTime due; boolean allDay;
        boolean late(LocalDate today) { return allDay ? due.toLocalDate().isBefore(today) : due.toInstant().isBefore(Instant.now()); }
    }

    private static RemoteViews draw(Context c) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_today);
        List<Job> jobs = new ArrayList<>();
        JSONObject text = new JSONObject(), seen = new JSONObject();
        LocalDate today = LocalDate.now(BAKU);
        boolean signedIn = false;
        try {
            seen = new JSONObject(Shared.store(c).getString("widget", ""));
            signedIn = true;
            text = seen.optJSONObject("text") == null ? text : seen.getJSONObject("text");
            JSONArray rows = seen.getJSONArray("tasks");
            for (int i = 0; i < rows.length(); i++) {
                JSONObject t = rows.getJSONObject(i);
                if (t.isNull("due_at")) continue;
                Job j = new Job();
                j.id = t.getString("id");
                j.title = (t.isNull("icon") ? "" : t.optString("icon") + " ") + t.optString("title");
                j.due = Instant.parse(t.getString("due_at")).atZone(BAKU);
                j.allDay = t.optBoolean("all_day") || t.optInt("all_day") == 1;
                jobs.add(j);
            }
        } catch (JSONException | java.time.DateTimeException ignored) { /* nothing seen yet */ }
        jobs.sort((a, b) -> a.due.compareTo(b.due));
        boolean fresh = Math.abs(System.currentTimeMillis() - Shared.store(c).getLong("picked_at", 0)) < PICK_STAYS;
        LocalDate shown = fresh ? LocalDate.ofEpochDay(Shared.store(c).getLong("pick", today.toEpochDay())) : today;
        boolean picked = !shown.equals(today);
        drawMonth(c, v, seen, jobs, today, shown);
        if (picked) jobs.removeIf(j -> !j.due.toLocalDate().equals(shown));
        v.setTextViewText(R.id.day, picked ? shown.getDayOfMonth() + " " + name(seen, "months", shown.getMonthValue() - 1, shown.getMonth().getDisplayName(TextStyle.FULL, Locale.getDefault())) : text.optString("today", "Tasker"));
        v.setTextViewText(R.id.empty, signedIn ? text.optString(picked ? "none" : "free") : c.getString(R.string.widget_sign_in));
        v.setViewVisibility(R.id.empty, jobs.isEmpty() ? View.VISIBLE : View.GONE);
        for (int i = 0; i < ROW.length; i++) {
            v.setViewVisibility(ROW[i], i < jobs.size() ? View.VISIBLE : View.GONE);
            if (i >= jobs.size()) continue;
            Job j = jobs.get(i);
            boolean now = j.due.toLocalDate().equals(today), late = j.late(today);
            v.setTextViewText(TITLE[i], j.title);
            v.setTextViewText(TIME[i], j.allDay && (now || picked) ? text.optString("all_day") : j.due.format(DateTimeFormatter.ofPattern(now || picked ? "HH:mm" : j.allDay ? "dd.MM" : "dd.MM HH:mm")));
            v.setTextColor(TIME[i], c.getColor(late ? R.color.widget_late : R.color.widget_ink2));
            v.setOnClickPendingIntent(ROW[i], link(c, "task/" + j.id));
            v.setOnClickPendingIntent(TICK[i], PendingIntent.getBroadcast(c, j.id.hashCode(), new Intent(DONE, Uri.parse("tasker://done/" + j.id), c, TodayWidget.class).putExtra("id", j.id), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        }
        v.setOnClickPendingIntent(R.id.widget, link(c, "day"));
        v.setOnClickPendingIntent(R.id.mic, link(c, "voice"));
        return v;
    }
}
