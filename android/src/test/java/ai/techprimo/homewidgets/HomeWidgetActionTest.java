package ai.techprimo.homewidgets;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import java.io.File;
import java.nio.file.Files;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.json.JSONObject;
import org.junit.Before;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

public class HomeWidgetActionTest {

    private static final Instant NOON = Instant.parse("2030-01-31T12:00:00.123Z");

    @Rule
    public final TemporaryFolder temporary = new TemporaryFolder();

    private File folder;

    @Before
    public void folder() {
        folder = new File(temporary.getRoot(), "actions");
    }

    private void record(String name, Instant at) throws Exception {
        HomeWidgetAction.record(folder, name, new JSONObject().put("n", 1), at);
    }

    private List<String> names() throws Exception {
        List<String> names = new ArrayList<>();
        for (HomeWidgetAction action : HomeWidgetAction.list(folder)) names.add(action.name);
        return names;
    }

    @Test
    public void aTapIsReadBackWhole() throws Exception {
        assertEquals(List.of(), names());
        record("tap", NOON);
        HomeWidgetAction action = HomeWidgetAction.list(folder).get(0);
        assertEquals("tap", action.name);
        assertEquals(1, action.data.getInt("n"));
        assertEquals(NOON, OffsetDateTime.parse(action.at).toInstant());
    }

    @Test
    public void onlyTheNamedOnesAreRemoved() throws Exception {
        record("a", NOON);
        record("b", NOON.plusSeconds(1));
        String first = HomeWidgetAction.list(folder).get(0).id;
        record("c", NOON.plusSeconds(2));
        HomeWidgetAction.remove(folder, List.of(first, "unknown", "../a"));
        assertEquals(List.of("b", "c"), names());
        HomeWidgetAction.clear(folder);
        assertEquals(List.of(), names());
    }

    @Test
    public void theOrderHoldsWhenTheClockIsSetBack() throws Exception {
        record("a", NOON);
        record("b", NOON.minusSeconds(3600));
        record("c", NOON.minusSeconds(3600));
        assertEquals(List.of("a", "b", "c"), names());
    }

    @Test
    public void theOldestGoPastTheLimit() throws Exception {
        for (int i = 0; i < HomeWidgetAction.LIMIT + 3; i++) record("" + i, NOON.plusSeconds(i));
        List<String> names = names();
        assertEquals(200, names.size());
        assertEquals("3", names.get(0));
        assertEquals("202", names.get(199));
    }

    @Test
    public void aDamagedOneAndAnOldLeftoverGo() throws Exception {
        record("a", NOON);
        File damaged = new File(folder, "00000000000000001-x.json");
        File old = new File(folder, "old.part");
        File young = new File(folder, "young.part");
        for (File file : List.of(damaged, old, young)) Files.writeString(file.toPath(), "{");
        assertTrue(old.setLastModified(System.currentTimeMillis() - 7_200_000));
        assertEquals(List.of("a"), names());
        assertEquals(List.of(false, false, true), List.of(damaged.exists(), old.exists(), young.exists()));
    }

    /** The other process: 150 taps while this one takes them. */
    public static void main(String[] args) throws Exception {
        for (int i = 0; i < 150; i++) {
            HomeWidgetAction.record(new File(args[0]), args[1] + i, new JSONObject(), Instant.now());
            Thread.sleep(1);
        }
    }

    @Test
    public void nothingIsLostBetweenTwoProcesses() throws Exception {
        List<Process> writers = new ArrayList<>();
        String java = System.getProperty("java.home") + "/bin/java";
        for (String name : List.of("a", "b")) {
            writers.add(
                new ProcessBuilder(java, "-cp", System.getProperty("java.class.path"), getClass().getName(), folder.getPath(), name)
                    .inheritIO()
                    .start()
            );
        }
        Set<String> seen = new HashSet<>();
        boolean running = true;
        while (running) {
            running = writers.stream().anyMatch(Process::isAlive);
            List<String> ids = new ArrayList<>();
            for (HomeWidgetAction action : HomeWidgetAction.list(folder)) {
                assertTrue("twice: " + action.name, seen.add(action.name));
                ids.add(action.id);
            }
            HomeWidgetAction.remove(folder, ids);
        }
        for (Process writer : writers) assertEquals(0, writer.waitFor());
        assertEquals(300, seen.size());
    }
}
