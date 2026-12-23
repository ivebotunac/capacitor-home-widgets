package ai.techprimo.homewidgets;

import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.DirectoryIteratorException;
import java.nio.file.DirectoryStream;
import java.nio.file.Files;
import java.nio.file.NoSuchFileException;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import org.json.JSONException;
import org.json.JSONObject;

/** A tap that waits for the app. Each is a file of its own, so no process ever changes what another one wrote. */
public final class HomeWidgetAction {

    static final int LIMIT = 200;
    private static final String SUFFIX = ".json";
    private static final long LEFTOVER_MS = 3_600_000;
    private static final DateTimeFormatter AT = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss.SSSXXX", Locale.ROOT);

    public final String id;
    public final String name;
    public final JSONObject data;
    /** The moment of the tap, ISO with the phone's offset. */
    public final String at;

    private HomeWidgetAction(String id, JSONObject body) throws JSONException {
        this.id = id;
        name = body.getString("name");
        data = body.getJSONObject("data");
        at = body.getString("at");
    }

    static void record(File folder, String name, JSONObject data, Instant now) throws IOException, JSONException {
        Files.createDirectories(folder.toPath());
        String body = new JSONObject()
            .put("name", name)
            .put("data", data)
            .put("at", AT.format(now.atZone(ZoneId.systemDefault())))
            .toString();
        // Never before a tap that already waits, so the order holds when the clock is set back
        List<String> waiting = ids(folder);
        long last = waiting.isEmpty() ? 0 : moment(waiting.get(waiting.size() - 1));
        long moment = Math.max(ChronoUnit.MICROS.between(Instant.EPOCH, now), last + 1);
        String id = String.format(Locale.ROOT, "%017d-%s", moment, UUID.randomUUID());
        Path part = folder.toPath().resolve(id + ".part");
        Files.write(part, body.getBytes(StandardCharsets.UTF_8));
        Files.move(part, file(folder, id), StandardCopyOption.ATOMIC_MOVE);
        waiting = ids(folder);
        for (String old : waiting.subList(0, Math.max(0, waiting.size() - LIMIT))) Files.deleteIfExists(file(folder, old));
    }

    /** Oldest first. */
    static List<HomeWidgetAction> list(File folder) throws IOException {
        dropLeftovers(folder);
        List<HomeWidgetAction> actions = new ArrayList<>();
        for (String id : ids(folder)) {
            Path file = file(folder, id);
            String body;
            try {
                body = new String(Files.readAllBytes(file), StandardCharsets.UTF_8);
            } catch (IOException taken) {
                continue;
            }
            try {
                actions.add(new HomeWidgetAction(id, new JSONObject(body)));
            } catch (JSONException damaged) {
                // It will never read better
                Files.deleteIfExists(file);
            }
        }
        return actions;
    }

    static void remove(File folder, Collection<String> taken) throws IOException {
        for (String id : ids(folder)) if (taken.contains(id)) Files.deleteIfExists(file(folder, id));
    }

    static void clear(File folder) throws IOException {
        remove(folder, ids(folder));
    }

    private static Path file(File folder, String id) {
        return folder.toPath().resolve(id + SUFFIX);
    }

    private static List<String> ids(File folder) throws IOException {
        List<String> ids = new ArrayList<>();
        try (DirectoryStream<Path> files = Files.newDirectoryStream(folder.toPath(), "*" + SUFFIX)) {
            for (Path file : files) {
                String name = file.getFileName().toString();
                ids.add(name.substring(0, name.length() - SUFFIX.length()));
            }
        } catch (NoSuchFileException untapped) {
            return ids;
        } catch (DirectoryIteratorException error) {
            throw error.getCause();
        }
        Collections.sort(ids);
        return ids;
    }

    private static long moment(String id) {
        try {
            return Long.parseLong(id.substring(0, Math.min(17, id.length())));
        } catch (NumberFormatException foreign) {
            return 0;
        }
    }

    // What a process killed in the middle of a write left behind; a younger one may still be written
    private static void dropLeftovers(File folder) {
        File[] parts = folder.listFiles((parent, name) -> !name.endsWith(SUFFIX));
        if (parts == null) return;
        for (File part : parts) if (part.lastModified() < System.currentTimeMillis() - LEFTOVER_MS) part.delete();
    }
}
