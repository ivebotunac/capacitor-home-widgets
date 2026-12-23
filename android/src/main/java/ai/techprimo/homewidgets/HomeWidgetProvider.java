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
import android.os.Bundle;
import android.widget.RemoteViews;
import java.time.ZonedDateTime;
import org.json.JSONObject;

/**
 * The base of an app's widget. It redraws on every write, on a resize, at midnight, at the hours the
 * widget asks for and when the clock or the time zone is changed.
 */
public abstract class HomeWidgetProvider extends AppWidgetProvider {

    /** One widget, drawn from the snapshot (null without one) at its size in dp. */
    protected abstract RemoteViews render(Context context, JSONObject snapshot, int widthDp, int heightDp);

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
        if (url != null) intent.setAction(Intent.ACTION_VIEW).setData(Uri.parse(url));
        return PendingIntent.getActivity(context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        String action = intent.getAction();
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
    public void onDisabled(Context context) {
        context.getSystemService(AlarmManager.class).cancel(redraw(context));
    }

    private void draw(Context context, AppWidgetManager manager, int id, JSONObject snapshot) {
        Bundle options = manager.getAppWidgetOptions(id);
        // The launcher reports the portrait size as the narrowest width and the tallest height
        int width = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH);
        int height = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT);
        manager.updateAppWidget(id, render(context, snapshot, width, height));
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

    static int count(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        if (manager == null) return 0;
        int count = 0;
        for (ComponentName provider : providers(context, manager)) count += manager.getAppWidgetIds(provider).length;
        return count;
    }

    private static java.util.List<ComponentName> providers(Context context, AppWidgetManager manager) {
        java.util.List<ComponentName> providers = new java.util.ArrayList<>();
        for (AppWidgetProviderInfo info : manager.getInstalledProvidersForPackage(context.getPackageName(), null)) {
            providers.add(info.provider);
        }
        return providers;
    }
}
