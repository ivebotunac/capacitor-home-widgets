package ai.techprimo.homewidgets;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONObject;

@CapacitorPlugin(name = "HomeWidgets")
public class HomeWidgetsPlugin extends Plugin {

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
        HomeWidgetProvider.refresh(getContext());
        call.resolve();
    }

    @PluginMethod
    public void getWidgetCount(PluginCall call) {
        JSObject result = new JSObject();
        result.put("count", HomeWidgetProvider.count(getContext()));
        call.resolve(result);
    }
}
