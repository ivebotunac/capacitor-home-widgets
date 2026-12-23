package ai.techprimo.homewidgets;

import android.content.Context;
import android.content.SharedPreferences;
import org.json.JSONException;
import org.json.JSONObject;

/** The one snapshot the app writes and its widgets read. */
public final class HomeWidgetStore {

    private HomeWidgetStore() {}

    private static SharedPreferences preferences(Context context) {
        return context.getSharedPreferences("home-widgets", Context.MODE_PRIVATE);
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
}
