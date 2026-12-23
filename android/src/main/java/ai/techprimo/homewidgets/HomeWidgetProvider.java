package ai.techprimo.homewidgets;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.appwidget.AppWidgetProviderInfo;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.Log;
import android.widget.RemoteViews;
import java.io.IOException;
import java.time.Instant;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * The base of an app's widget. It redraws on every write, on a resize, at midnight, at the hours the
 * widget asks for and when the clock or the time zone is changed.
 */
public abstract class HomeWidgetProvider extends AppWidgetProvider {

    private static final String ACTION_TAPPED = "ai.techprimo.homewidgets.TAPPED";
    private static final String ACTION_PINNED = "ai.techprimo.homewidgets.PINNED";
    private static final String EXTRA_NAME = "name";
    private static final String EXTRA_DATA = "data";
    private static final String EXTRA_CHOICE = "choice";

    /** One widget, drawn from the snapshot (null without one) at its size in dp. */
    protected abstract RemoteViews render(Context context, int widgetId, JSONObject snapshot, int widthDp, int heightDp);

    /** Hours of the day, besides midnight, at which the widget looks different. */
    protected int[] hours(JSONObject snapshot) {
        return new int[0];
    }

    /** A tap that opens the app; with a url, the app's appUrlOpen listener receives it. */
    protected PendingIntent open(Context context, String url) {
        PackageManager packages = context.getPackageManager();
        Intent intent = packages.getLaunchIntentForPackage(context.getPackageName());
        // An app with one launcher alias per icon disables this one when the icon changes
        try {
            String activity = packages.getActivityInfo(intent.getComponent(), 0).targetActivity;
            if (activity != null) intent.setClassName(context.getPackageName(), activity);
        } catch (PackageManager.NameNotFoundException error) {
            throw new IllegalStateException(error);
        }
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        if (url == null) return PendingIntent.getActivity(context, 0, intent, flags);
        // Android starts a killed app again with the intent that began its task, so that one never carries the url
        Intent view = new Intent(intent).setAction(Intent.ACTION_VIEW).setData(Uri.parse(url));
        return PendingIntent.getActivities(context, 0, new Intent[] { intent, view }, flags);
    }

    /** A tap that is kept for the app, which stays closed; the widgets are redrawn. Data may be null. */
    protected PendingIntent action(Context context, String name, JSONObject data) {
        String json = data == null ? "{}" : data.toString();
        Intent intent = new Intent(ACTION_TAPPED)
            .setComponent(new ComponentName(context, getClass()))
            // Extras do not tell two pending intents apart, the uri does
            .setData(Uri.fromParts("home-widget", name + " " + json, null))
            .addFlags(Intent.FLAG_RECEIVER_FOREGROUND)
            .putExtra(EXTRA_NAME, name)
            .putExtra(EXTRA_DATA, json);
        return PendingIntent.getBroadcast(context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** The taps the app has not taken yet, oldest first. */
    public static List<HomeWidgetAction> actions(Context context) {
        try {
            return HomeWidgetAction.list(HomeWidgetStore.actions(context));
        } catch (IOException error) {
            Log.e("HomeWidgets", "Could not read the actions", error);
            return new ArrayList<>();
        }
    }

    /** The id chosen for this widget, or null when nothing was chosen or the snapshot no longer offers it. */
    public static String choice(Context context, int widgetId) {
        AppWidgetProviderInfo info = AppWidgetManager.getInstance(context).getAppWidgetInfo(widgetId);
        return info == null ? null : HomeWidgetStore.choice(context, widgetId, kind(info.provider));
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        String action = intent.getAction();
        if (ACTION_TAPPED.equals(action)) {
            tapped(context, intent);
            return;
        }
        if (ACTION_PINNED.equals(action)) {
            int id = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
            HomeWidgetStore.choose(context, id, intent.getStringExtra(EXTRA_CHOICE));
            onUpdate(context, AppWidgetManager.getInstance(context), new int[] { id });
            return;
        }
        if (Intent.ACTION_TIME_CHANGED.equals(action) || Intent.ACTION_TIMEZONE_CHANGED.equals(action)) {
            AppWidgetManager manager = AppWidgetManager.getInstance(context);
            int[] ids = manager.getAppWidgetIds(new ComponentName(context, getClass()));
            if (ids.length > 0) onUpdate(context, manager, ids);
            return;
        }
        super.onReceive(context, intent);
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        JSONObject snapshot = HomeWidgetStore.read(context);
        for (int id : ids) draw(context, manager, id, snapshot);
        // Inexact and without waking the phone: it fires as soon as someone could see the widget
        ZonedDateTime next = HomeWidgetClock.next(ZonedDateTime.now(), hours(snapshot));
        context.getSystemService(AlarmManager.class).set(AlarmManager.RTC, next.toInstant().toEpochMilli(), redraw(context));
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, Bundle options) {
        draw(context, manager, id, HomeWidgetStore.read(context));
    }

    @Override
    public void onDeleted(Context context, int[] ids) {
        for (int id : ids) HomeWidgetStore.choose(context, id, null);
    }

    // A backup brought to another phone gives every widget a new id
    @Override
    public void onRestored(Context context, int[] oldIds, int[] newIds) {
        String[] chosen = new String[oldIds.length];
        for (int i = 0; i < oldIds.length; i++) {
            chosen[i] = HomeWidgetStore.chosen(context, oldIds[i]);
            HomeWidgetStore.choose(context, oldIds[i], null);
        }
        for (int i = 0; i < newIds.length; i++) HomeWidgetStore.choose(context, newIds[i], chosen[i]);
    }

    @Override
    public void onDisabled(Context context) {
        context.getSystemService(AlarmManager.class).cancel(redraw(context));
    }

    private void draw(Context context, AppWidgetManager manager, int id, JSONObject snapshot) {
        Bundle options = manager.getAppWidgetOptions(id);
        manager.updateAppWidget(id, render(context, id, snapshot, width(options), height(options)));
    }

    // The launcher reports the portrait size as the narrowest width and the tallest height
    private static int width(Bundle options) {
        return options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH);
    }

    private static int height(Bundle options) {
        return options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT);
    }

    private void tapped(Context context, Intent intent) {
        try {
            JSONObject data = new JSONObject(intent.getStringExtra(EXTRA_DATA));
            HomeWidgetAction.record(HomeWidgetStore.actions(context), intent.getStringExtra(EXTRA_NAME), data, Instant.now());
        } catch (IOException | JSONException error) {
            Log.e("HomeWidgets", "Could not keep a tap", error);
            return;
        }
        refresh(context);
        HomeWidgetsPlugin.tapped();
    }

    private PendingIntent redraw(Context context) {
        ComponentName provider = new ComponentName(context, getClass());
        Intent intent = new Intent(AppWidgetManager.ACTION_APPWIDGET_UPDATE)
            .setComponent(provider)
            .putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, AppWidgetManager.getInstance(context).getAppWidgetIds(provider));
        return PendingIntent.getBroadcast(context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static void refresh(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        if (manager == null) return;
        for (ComponentName provider : providers(context, manager)) {
            int[] ids = manager.getAppWidgetIds(provider);
            if (ids.length == 0) continue;
            context.sendBroadcast(
                new Intent(AppWidgetManager.ACTION_APPWIDGET_UPDATE)
                    .setComponent(provider)
                    .putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids)
            );
        }
    }

    /** Every placed widget as its kind and the size it is drawn at. */
    static List<String[]> placed(Context context) {
        List<String[]> placed = new ArrayList<>();
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        if (manager == null) return placed;
        for (ComponentName provider : providers(context, manager)) {
            for (int id : manager.getAppWidgetIds(provider)) {
                Bundle options = manager.getAppWidgetOptions(id);
                placed.add(new String[] { kind(provider), width(options) + "x" + height(options) });
            }
        }
        return placed;
    }

    /** False when the launcher cannot; throws for a kind the app does not have. */
    static boolean pin(Context context, String kind, String choice) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        if (manager == null || !manager.isRequestPinAppWidgetSupported()) return false;
        for (ComponentName provider : providers(context, manager)) {
            if (!kind(provider).equals(kind)) continue;
            PendingIntent placed = null;
            if (choice != null) {
                Intent intent = new Intent(ACTION_PINNED).setComponent(provider).putExtra(EXTRA_CHOICE, choice);
                // The system fills in the id of the new widget, which an immutable one would refuse
                int mutable = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S ? PendingIntent.FLAG_MUTABLE : 0;
                placed = PendingIntent.getBroadcast(context, choice.hashCode(), intent, PendingIntent.FLAG_UPDATE_CURRENT | mutable);
            }
            return manager.requestPinAppWidget(provider, null, placed);
        }
        throw new IllegalArgumentException("No widget of the kind " + kind);
    }

    static String kind(ComponentName provider) {
        return provider.getClassName().substring(provider.getClassName().lastIndexOf('.') + 1);
    }

    private static List<ComponentName> providers(Context context, AppWidgetManager manager) {
        List<ComponentName> providers = new ArrayList<>();
        for (AppWidgetProviderInfo info : manager.getInstalledProvidersForPackage(context.getPackageName(), null)) {
            providers.add(info.provider);
        }
        return providers;
    }
}
