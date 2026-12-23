package ai.techprimo.homewidgets;

import android.R;
import android.app.Activity;
import android.app.AlertDialog;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProviderInfo;
import android.content.Intent;
import android.content.res.Configuration;
import android.os.Bundle;
import org.json.JSONArray;

/** What the launcher opens when a widget that names it in android:configure is placed or edited. */
public class HomeWidgetChoiceActivity extends Activity {

    private AlertDialog dialog;
    private AppWidgetProviderInfo info;
    private int id;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        id = getIntent().getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
        // Leaving without a choice leaves the widget unplaced
        setResult(RESULT_CANCELED, result());
        info = AppWidgetManager.getInstance(this).getAppWidgetInfo(id);
        if (info == null || !getPackageName().equals(info.provider.getPackageName())) {
            finish();
            return;
        }
        JSONArray choices = HomeWidgetStore.choices(HomeWidgetStore.read(this), HomeWidgetProvider.kind(info.provider));
        if (choices.length() == 0) {
            place();
            return;
        }
        String[] titles = new String[choices.length()];
        for (int i = 0; i < titles.length; i++) titles[i] = choices.optJSONObject(i).optString("title");
        boolean night = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
        dialog = new AlertDialog.Builder(
            this,
            night ? R.style.Theme_DeviceDefault_Dialog_Alert : R.style.Theme_DeviceDefault_Light_Dialog_Alert
        )
            .setTitle(info.loadLabel(getPackageManager()))
            .setSingleChoiceItems(titles, HomeWidgetStore.position(choices, HomeWidgetStore.chosen(this, id)), (list, position) -> {
                HomeWidgetStore.choose(this, id, choices.optJSONObject(position).optString("id"));
                place();
            })
            .setOnCancelListener((cancelled) -> finish())
            .show();
    }

    @Override
    protected void onDestroy() {
        if (dialog != null) dialog.dismiss();
        super.onDestroy();
    }

    private void place() {
        // The system leaves the first drawing of a configured widget to this screen
        sendBroadcast(
            new Intent(AppWidgetManager.ACTION_APPWIDGET_UPDATE)
                .setComponent(info.provider)
                .putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, new int[] { id })
        );
        setResult(RESULT_OK, result());
        finish();
    }

    private Intent result() {
        return new Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id);
    }
}
