package ai.techprimo.homewidgets;

import android.content.Context;
import android.content.SharedPreferences;
import java.io.File;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** The one snapshot the app writes and its widgets read, and what was chosen for each widget. */
public final class HomeWidgetStore {

    private HomeWidgetStore() {}

    private static SharedPreferences preferences(Context context) {
        return context.getSharedPreferences("home-widgets", Context.MODE_PRIVATE);
    }

    static File actions(Context context) {
        return new File(context.getFilesDir(), "home-widgets-actions");
    }

    static void write(Context context, String snapshot) {
        preferences(context).edit().putString("snapshot", snapshot).apply();
    }

    /** Null when nothing was written or it was cleared. */
    public static JSONObject read(Context context) {
        String snapshot = preferences(context).getString("snapshot", null);
        if (snapshot == null) return null;
        try {
            return new JSONObject(snapshot);
        } catch (JSONException unreadable) {
            return null;
        }
    }

    static String chosen(Context context, int widgetId) {
        return preferences(context).getString("choice-" + widgetId, null);
    }

    /** Null forgets it. */
    static void choose(Context context, int widgetId, String choice) {
        preferences(context)
            .edit()
            .putString("choice-" + widgetId, choice)
            .apply();
    }

    /** What was chosen, or null when the snapshot no longer offers it. */
    static String choice(Context context, int widgetId, String kind) {
        String chosen = chosen(context, widgetId);
        return position(choices(read(context), kind), chosen) < 0 ? null : chosen;
    }

    /** What the snapshot offers to choose from for a widget of this kind. */
    static JSONArray choices(JSONObject snapshot, String kind) {
        JSONObject choices = snapshot == null ? null : snapshot.optJSONObject("choices");
        JSONArray offered = choices == null ? null : choices.optJSONArray(kind);
        return offered == null ? new JSONArray() : offered;
    }

    /** The position of the choice with this id, or -1 when it is not offered. */
    static int position(JSONArray choices, String id) {
        for (int i = 0; i < choices.length(); i++) {
            JSONObject choice = choices.optJSONObject(i);
            if (id != null && choice != null && id.equals(choice.optString("id"))) return i;
        }
        return -1;
    }
}
