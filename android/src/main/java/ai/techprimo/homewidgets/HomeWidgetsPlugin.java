package ai.techprimo.homewidgets;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.IOException;
import org.json.JSONException;
import org.json.JSONObject;

@CapacitorPlugin(name = "HomeWidgets")
public class HomeWidgetsPlugin extends Plugin {

    private static volatile HomeWidgetsPlugin running;

    @Override
    public void load() {
        running = this;
    }

    @Override
    protected void handleOnDestroy() {
        if (running == this) running = null;
    }

    static void tapped() {
        HomeWidgetsPlugin plugin = running;
        if (plugin != null) plugin.notifyListeners("action", new JSObject());
    }

    @PluginMethod
    public void write(PluginCall call) {
        JSObject snapshot = call.getObject("snapshot");
        if (snapshot == null) {
            call.reject("snapshot must be an object");
            return;
        }
        HomeWidgetStore.write(getContext(), snapshot.toString());
        HomeWidgetProvider.refresh(getContext());
        call.resolve();
    }

    @PluginMethod
    public void read(PluginCall call) {
        JSONObject snapshot = HomeWidgetStore.read(getContext());
        JSObject result = new JSObject();
        result.put("snapshot", snapshot == null ? JSONObject.NULL : snapshot);
        call.resolve(result);
    }

    @PluginMethod
    public void clear(PluginCall call) {
        HomeWidgetStore.write(getContext(), null);
        try {
            HomeWidgetAction.clear(HomeWidgetStore.actions(getContext()));
        } catch (IOException error) {
            call.reject("Could not clear the actions", error);
            return;
        } finally {
            HomeWidgetProvider.refresh(getContext());
        }
        call.resolve();
    }

    @PluginMethod
    public void getActions(PluginCall call) {
        JSArray actions = new JSArray();
        try {
            for (HomeWidgetAction action : HomeWidgetAction.list(HomeWidgetStore.actions(getContext()))) {
                JSObject item = new JSObject();
                item.put("id", action.id);
                item.put("name", action.name);
                item.put("data", action.data);
                item.put("at", action.at);
                actions.put(item);
            }
        } catch (IOException error) {
            call.reject("Could not read the actions", error);
            return;
        }
        call.resolve(new JSObject().put("actions", actions));
    }

    @PluginMethod
    public void removeActions(PluginCall call) {
        JSArray ids = call.getArray("ids");
        if (ids == null) {
            call.reject("ids must be an array of strings");
            return;
        }
        try {
            HomeWidgetAction.remove(HomeWidgetStore.actions(getContext()), ids.<String>toList());
        } catch (IOException | JSONException error) {
            call.reject("Could not remove the actions", error);
            return;
        }
        HomeWidgetProvider.refresh(getContext());
        call.resolve();
    }

    @PluginMethod
    public void getWidgets(PluginCall call) {
        JSArray widgets = new JSArray();
        try {
            for (String[] widget : HomeWidgetProvider.placed(getContext())) {
                widgets.put(new JSObject().put("kind", widget[0]).put("size", widget[1]));
            }
        } catch (RuntimeException error) {
            call.reject("Could not read the widgets", error);
            return;
        }
        call.resolve(new JSObject().put("widgets", widgets));
    }

    @PluginMethod
    public void requestPin(PluginCall call) {
        String kind = call.getString("kind");
        if (kind == null) {
            call.reject("kind must be a string");
            return;
        }
        try {
            boolean requested = HomeWidgetProvider.pin(getContext(), kind, call.getString("choice"));
            call.resolve(new JSObject().put("requested", requested));
        } catch (RuntimeException error) {
            call.reject(error.getMessage(), error);
        }
    }
}
