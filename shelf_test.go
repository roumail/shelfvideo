package main

// Prepare and the shelf (shelf.go): an original already prepared is skipped
// wherever its file now is and whatever it is now called. The tools are
// faked as in prepare_test.go.

import (
	"archive/tar"
	"bytes"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
)

func TestPrepareNamesTheOriginalInShelfvideoJSON(t *testing.T) {
	b := newBatch(t, "Film.mp4")
	if code, _, stderr := b.run(t, "--dest", b.dest, b.in); code != 0 {
		t.Fatal(stderr)
	}
	m, ok := readMetadata(filepath.Join(b.dest, "Film.shelfvideo"))
	want, _ := fingerprint(filepath.Join(b.in, "Film.mp4"))
	if !ok || m.Title != "Film" || m.Source != want || !strings.HasPrefix(want, "sha256:") {
		t.Fatalf("metadata %+v, want source %q", m, want)
	}
}

func TestPrepareSkipsAnOriginalRenamedOrMovedOnTheShelf(t *testing.T) {
	b := newBatch(t, "Film.mp4", "Song.mp4")
	b.run(t, "--dest", b.dest, b.in)
	os.Rename(filepath.Join(b.dest, "Film.shelfvideo"), filepath.Join(b.dest, "My Film.shelfvideo"))
	os.MkdirAll(filepath.Join(b.dest, "Music"), 0o755)
	os.Rename(filepath.Join(b.dest, "Song.shelfvideo"), filepath.Join(b.dest, "Music", "Song.shelfvideo"))

	code, stdout, stderr := b.run(t, "--dest", b.dest, b.in)
	if code != 0 {
		t.Fatal(stderr)
	}
	if got := b.library(t); !slices.Equal(got, []string{"Music/Song.shelfvideo", "My Film.shelfvideo"}) {
		t.Fatalf("library %v", got)
	}
	for _, line := range []string{"already prepared, now at: My Film.shelfvideo", "already prepared, now at: Music/Song.shelfvideo", "skipped (already there): 2"} {
		if !strings.Contains(stdout, line) {
			t.Fatalf("stdout %q lacks %q", stdout, line)
		}
	}
}

func TestPrepareSkipsAnOriginalGivenTwiceInOneBatch(t *testing.T) {
	b := newBatch(t, "Film.mp4")
	os.WriteFile(filepath.Join(b.in, "Film again.mp4"), []byte("source video Film.mp4"), 0o644)
	_, stdout, _ := b.run(t, "--dest", b.dest, b.in)
	if got := b.library(t); !slices.Equal(got, []string{"Film again.shelfvideo"}) { // in path order
		t.Fatalf("library %v", got)
	}
	if !strings.Contains(stdout, "already prepared, now at: Film again.shelfvideo") {
		t.Fatalf("stdout %q", stdout)
	}
}

// Regression: a different video whose title was already on the shelf was
// reported as "already prepared" and never reached it.
func TestPrepareNumbersADifferentVideoWithATitleAlreadyThere(t *testing.T) {
	b := newBatch(t, "A/S01E03.mp4", "B/S01E03.mp4", "C/S01E03.mp4")
	code, stdout, stderr := b.run(t, "--dest", b.dest, b.in)
	if code != 0 {
		t.Fatal(stderr)
	}
	want := []string{"S01E03 (2).shelfvideo", "S01E03 (3).shelfvideo", "S01E03.shelfvideo"}
	if got := b.library(t); !slices.Equal(got, want) {
		t.Fatalf("library %v, stdout %q", got, stdout)
	}
	for _, line := range []string{"another video has this title; this one is: S01E03 (2)", "prepared: 3   skipped (already there): 0"} {
		if !strings.Contains(stdout, line) {
			t.Fatalf("stdout %q lacks %q", stdout, line)
		}
	}
	// Each file is its own video, titled as it is named.
	for file, original := range map[string]string{"S01E03": "A", "S01E03 (2)": "B", "S01E03 (3)": "C"} {
		m, ok := readMetadata(filepath.Join(b.dest, file+ext))
		source, _ := fingerprint(filepath.Join(b.in, original, "S01E03.mp4"))
		if !ok || m.Title != file || m.Source != source {
			t.Fatalf("%s: metadata %+v, want source %q", file, m, source)
		}
	}
	// Running it again knows all three, and writes nothing.
	_, stdout, _ = b.run(t, "--dest", b.dest, b.in)
	if got := b.library(t); !slices.Equal(got, want) || !strings.Contains(stdout, "prepared: 0   skipped (already there): 3") {
		t.Fatalf("again: library %v, stdout %q", got, stdout)
	}
}

func TestPrepareNumbersATypedTitleAndFitsTheNumberIn(t *testing.T) {
	b := newBatch(t, "A.mp4", "B.mp4")
	long := strings.Repeat("Word ", 18) + "Final" // 95 bytes, the most a title can have
	for _, name := range []string{"A.mp4", "B.mp4"} {
		if code, _, stderr := b.run(t, "--title", long, "--dest", b.dest, filepath.Join(b.in, name)); code != 0 {
			t.Fatal(stderr)
		}
	}
	want := []string{strings.TrimSpace(strings.Repeat("Word ", 18)) + " (2)" + ext, long + ext}
	if got := b.library(t); !slices.Equal(got, want) {
		t.Fatalf("library %q, want %q", got, want)
	}
}

func TestPrepareDryRunNumbersTitlesAsARealRunWould(t *testing.T) {
	b := newBatch(t, "A/S01E03.mp4", "B/S01E03.mp4")
	os.WriteFile(filepath.Join(b.in, "Same as A.mp4"), []byte("source video A/S01E03.mp4"), 0o644)
	_, stdout, _ := b.run(t, "--dry-run", "--dest", b.dest, b.in)
	for _, name := range []string{"S01E03", "S01E03 (2)"} {
		if !strings.Contains(stdout, "would write: "+filepath.Join(b.dest, name+ext)+"\n") {
			t.Fatalf("stdout %q lacks %q", stdout, name)
		}
	}
	if !strings.Contains(stdout, "would prepare: 2   skipped (already there): 1") {
		t.Fatalf("stdout %q", stdout)
	}
	if got := b.library(t); len(got) != 0 {
		t.Fatalf("library %v", got)
	}
}

func TestPrepareSkipsATitleWhoseFileDoesNotNameItsOriginal(t *testing.T) {
	b := newBatch(t, "Film.mp4")
	os.WriteFile(filepath.Join(b.dest, "Film.shelfvideo"), []byte("unreadable"), 0o644)
	_, stdout, _ := b.run(t, "--dest", b.dest, b.in)
	if got := b.library(t); !slices.Equal(got, []string{"Film.shelfvideo"}) || !strings.Contains(stdout, "already prepared: Film") {
		t.Fatalf("library %v, stdout %q", got, stdout)
	}
}

func TestPrepareKnowsFilesFromBeforeTheFingerprintByTitle(t *testing.T) {
	b := newBatch(t, "Film.mp4", "Other.mp4")
	// "Film", packed without a source, has since been moved into a folder.
	folder := filepath.Join(b.dest, "Old", "Film")
	os.MkdirAll(folder, 0o755)
	for _, name := range append([]string{"Film.mpd"}, parts...) {
		os.WriteFile(filepath.Join(folder, name), []byte(name), 0o644)
	}
	if _, err := pack(folder); err != nil {
		t.Fatal(err)
	}
	os.RemoveAll(folder)

	_, stdout, _ := b.run(t, "--dest", b.dest, b.in)
	if got := b.library(t); !slices.Equal(got, []string{"Old/Film.shelfvideo", "Other.shelfvideo"}) {
		t.Fatalf("library %v", got)
	}
	if !strings.Contains(stdout, "already prepared, now at: Old/Film.shelfvideo") {
		t.Fatalf("stdout %q", stdout)
	}
}

func TestPrepareSkipsAnOriginalPreparedBeforeTheRename(t *testing.T) {
	b := newBatch(t, "Film.mp4")
	source, _ := fingerprint(filepath.Join(b.in, "Film.mp4"))
	var buf bytes.Buffer
	w := tar.NewWriter(&buf)
	header := []byte(`{"format":2,"title":"Film","source":"` + source + `"}`)
	w.WriteHeader(&tar.Header{Name: "kidsvideo.json", Mode: 0o644, Size: int64(len(header)), Format: tar.FormatUSTAR})
	w.Write(header)
	w.Close()
	os.WriteFile(filepath.Join(b.dest, "Film.kidsvideo"), buf.Bytes(), 0o644)

	code, stdout, stderr := b.run(t, "--dest", b.dest, b.in)
	if code != 0 {
		t.Fatal(stderr)
	}
	if got := b.library(t); !slices.Equal(got, []string{"Film.kidsvideo"}) {
		t.Fatalf("library %v", got)
	}
	if !strings.Contains(stdout, "already prepared, now at: Film.kidsvideo") {
		t.Fatalf("stdout %q", stdout)
	}
}

func TestShelfLeavesOutFilesItCannotRead(t *testing.T) {
	dir := t.TempDir()
	os.WriteFile(filepath.Join(dir, "broken.shelfvideo"), []byte("not a tar"), 0o644)
	if s := readShelf(dir); len(s.bySource)+len(s.byTitle) != 0 {
		t.Fatalf("shelf %+v", s)
	}
}

func TestFingerprintReadsSizeAndBothEnds(t *testing.T) {
	dir := t.TempDir()
	big := bytes.Repeat([]byte("x"), 3*fingerprintSpan)
	write := func(name string, data []byte) string {
		path := filepath.Join(dir, name)
		os.WriteFile(path, data, 0o644)
		return path
	}
	sum := func(path string) string {
		s, err := fingerprint(path)
		if err != nil {
			t.Fatal(err)
		}
		return s
	}
	a := sum(write("a", big))
	if sum(write("same", slices.Clone(big))) != a {
		t.Fatal("the same bytes gave another fingerprint")
	}
	end := slices.Clone(big)
	end[len(end)-1] = 'y'
	longer := append(slices.Clone(big), 'x')
	if sum(write("end", end)) == a || sum(write("longer", longer)) == a {
		t.Fatal("a change at the end or in size went unnoticed")
	}
	if _, err := fingerprint(filepath.Join(dir, "missing")); err == nil {
		t.Fatal("no error for a missing file")
	}
}
