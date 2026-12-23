package ai.techprimo.homewidgets;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;

import android.content.Context;
import android.content.ContextWrapper;
import android.content.SharedPreferences;
import java.lang.reflect.Proxy;
import java.util.HashMap;
import java.util.Map;
import org.junit.Test;

public class HomeWidgetStoreTest {

    private static final String OFFER = "{\"choices\":{\"Leaf\":[{\"id\":\"a\",\"title\":\"A\"},{\"id\":\"b\",\"title\":\"B\"}]}}";

    private final Map<String, String> stored = new HashMap<>();
    private final Context context = new ContextWrapper(null) {
        @Override
        public SharedPreferences getSharedPreferences(String name, int mode) {
            return preferences();
        }
    };

    private SharedPreferences preferences() {
        SharedPreferences.Editor editor = fake(SharedPreferences.Editor.class);
        return (SharedPreferences) Proxy.newProxyInstance(
            getClass().getClassLoader(),
            new Class<?>[] { SharedPreferences.class },
            (self, method, args) -> method.getName().equals("edit") ? editor : stored.getOrDefault((String) args[0], (String) args[1])
        );
    }

    private <T> T fake(Class<T> type) {
        return type.cast(
            Proxy.newProxyInstance(getClass().getClassLoader(), new Class<?>[] { type }, (self, method, args) -> {
                if (method.getName().equals("apply")) return null;
                if (args[1] == null) stored.remove((String) args[0]);
                else stored.put((String) args[0], (String) args[1]);
                return self;
            })
        );
    }

    @Test
    public void aChoiceIsKeptPerWidget() {
        HomeWidgetStore.write(context, OFFER);
        HomeWidgetStore.choose(context, 7, "b");
        assertEquals("b", HomeWidgetStore.choice(context, 7, "Leaf"));
        assertNull(HomeWidgetStore.choice(context, 8, "Leaf"));
        assertNull(HomeWidgetStore.choice(context, 7, "Other"));
    }

    @Test
    public void aChoiceNoLongerOfferedIsNull() {
        HomeWidgetStore.write(context, OFFER);
        HomeWidgetStore.choose(context, 7, "b");
        HomeWidgetStore.write(context, "{\"choices\":{\"Leaf\":[{\"id\":\"a\",\"title\":\"A\"}]}}");
        assertNull(HomeWidgetStore.choice(context, 7, "Leaf"));
        HomeWidgetStore.write(context, null);
        assertNull(HomeWidgetStore.choice(context, 7, "Leaf"));
    }
}
