// Pure data helpers for the Todoist panel: response shaping, sorting, and
// error-message translation. No QML/Qt types here so this stays testable on
// its own — the panel owns everything stateful (curl processes, settings
// file, UI).

function safeTrim(value) {
  return String(value === undefined || value === null ? "" : value).trim()
}

// Todoist filter query (e.g. "today | overdue"). Falls back to the default
// due/overdue view whenever the user clears the field.
function sanitizeFilter(filter) {
  var trimmed = safeTrim(filter)
  return trimmed === "" ? "today | overdue" : trimmed
}

function pad2(n) {
  return n < 10 ? "0" + n : String(n)
}

// due.date is either a plain "YYYY-MM-DD" or a full ISO timestamp depending
// on whether the task has a time component. The first 10 characters are the
// date either way.
function isoDatePrefix(dateStr) {
  var s = String(dateStr || "")
  return s.length >= 10 ? s.substring(0, 10) : s
}

function todayIsoDate() {
  var now = new Date()
  return now.getFullYear() + "-" + pad2(now.getMonth() + 1) + "-" + pad2(now.getDate())
}

function tomorrowIsoDate() {
  var now = new Date()
  now.setDate(now.getDate() + 1)
  return now.getFullYear() + "-" + pad2(now.getMonth() + 1) + "-" + pad2(now.getDate())
}

// Prefers Todoist's own human phrasing ("tomorrow at 10:00") and only falls
// back to the raw date when a task has a due date but no string form.
function taskDueLabel(task) {
  if (!task || !task.due) return ""
  return task.due.string || isoDatePrefix(task.due.date)
}

function taskIsOverdue(task) {
  if (!task || !task.due || !task.due.date) return false
  return isoDatePrefix(task.due.date) < todayIsoDate()
}

function taskDateGroup(task) {
  if (!task || !task.due || !task.due.date) return "no_date"
  var d = isoDatePrefix(task.due.date)
  if (!d || d.length < 10) return "no_date"
  var today = todayIsoDate()
  if (d < today) return "overdue"
  if (d === today) return "today"
  var tomorrow = tomorrowIsoDate()
  if (d === tomorrow) return "tomorrow"
  return "upcoming"
}

function taskPriorityGroup(task) {
  var p = (task && typeof task.priority === "number") ? task.priority : 1
  if (p === 4) return "p1"
  if (p === 3) return "p2"
  if (p === 2) return "p3"
  return "p4"
}

function taskLabels(task) {
  if (!task || task.labels === undefined || task.labels === null) return []
  var raw = task.labels

  if (typeof raw === "string") {
    var parts = raw.split(",")
    var strList = []
    for (var j = 0; j < parts.length; j++) {
      var s = safeTrim(parts[j])
      if (s !== "") strList.push(s)
    }
    return strList
  }

  if (Array.isArray(raw) || (typeof raw === "object" && typeof raw.length === "number")) {
    var list = []
    for (var i = 0; i < raw.length; i++) {
      var item = raw[i]
      var name = typeof item === "string" ? safeTrim(item) : (item && item.name ? safeTrim(item.name) : "")
      if (name !== "") list.push(name)
    }
    return list
  }

  if (typeof raw === "object") {
    var objList = []
    var keys = Object.keys(raw)
    for (var k = 0; k < keys.length; k++) {
      var val = raw[keys[k]]
      var valName = typeof val === "string" ? safeTrim(val) : (val && val.name ? safeTrim(val.name) : "")
      if (valName !== "") objList.push(valName)
    }
    return objList
  }

  return []
}

function taskLabelsText(task) {
  var list = taskLabels(task)
  if (!list || list.length === 0) return ""
  var out = []
  for (var i = 0; i < list.length; i++) {
    var item = safeTrim(list[i])
    if (item !== "") out.push("@" + item)
  }
  return out.join("  ")
}

function taskPrimaryTag(task) {
  var labels = taskLabels(task)
  return labels.length > 0 ? labels[0] : ""
}

function taskProjectName(task, projectsMap) {
  if (!task) return "No Project"
  var pid = task.project_id ? String(task.project_id) : ""
  if (!pid) return "Inbox"
  if (projectsMap && projectsMap[pid]) return projectsMap[pid]
  return "Project " + pid
}

function taskGroupKey(task, groupBy, quickView, projectsMap) {
  var g = groupBy || "default"
  if (g === "none") return ""
  if (g === "priority") return taskPriorityGroup(task)
  if (g === "date") return taskDateGroup(task)
  if (g === "project") {
    var pid = task && task.project_id ? String(task.project_id) : "inbox"
    return "proj_" + pid
  }
  if (g === "tag") {
    var tag = taskPrimaryTag(task)
    return tag === "" ? "tag_none" : ("tag_" + tag.toLowerCase())
  }
  if (g === "default") {
    if (quickView === "today") {
      var dg = taskDateGroup(task)
      return dg === "overdue" ? "overdue" : "today"
    }
    return ""
  }
  return ""
}

function taskGroupTitle(groupKey, count, projectsMap) {
  var c = typeof count === "number" ? (" · " + count) : ""
  if (!groupKey) return ""
  if (groupKey === "overdue") return "OVERDUE" + c
  if (groupKey === "today") return "TODAY" + c
  if (groupKey === "tomorrow") return "TOMORROW" + c
  if (groupKey === "upcoming") return "UPCOMING" + c
  if (groupKey === "no_date") return "NO DUE DATE" + c
  if (groupKey === "p1") return "PRIORITY 1" + c
  if (groupKey === "p2") return "PRIORITY 2" + c
  if (groupKey === "p3") return "PRIORITY 3" + c
  if (groupKey === "p4") return "PRIORITY 4" + c
  if (groupKey === "tag_none") return "NO TAGS" + c
  if (groupKey.indexOf("tag_") === 0) {
    var tag = groupKey.substring(4)
    return "@ " + tag.toUpperCase() + c
  }
  if (groupKey.indexOf("proj_") === 0) {
    var pid = groupKey.substring(5)
    var pName = (projectsMap && projectsMap[pid]) ? projectsMap[pid] : (pid === "inbox" ? "Inbox" : ("Project " + pid))
    return "# " + pName.toUpperCase() + c
  }
  return ""
}

function hasGroupSections(groupBy, quickView) {
  var g = groupBy || "default"
  if (g === "none") return false
  if (g === "priority" || g === "date" || g === "project" || g === "tag") return true
  if (g === "default" && quickView === "today") return true
  return false
}

function groupSortOrder(task, groupBy, quickView, projectsMap) {
  var g = groupBy || "default"
  if (g === "priority") {
    var p = (task && typeof task.priority === "number") ? task.priority : 1
    return String(5 - p)
  }
  if (g === "date") {
    var dg = taskDateGroup(task)
    if (dg === "overdue") return "1"
    if (dg === "today") return "2"
    if (dg === "tomorrow") return "3"
    if (dg === "upcoming") return "4"
    return "5"
  }
  if (g === "project") {
    var pName = taskProjectName(task, projectsMap).toLowerCase()
    return (pName === "inbox" ? "0_" : "1_") + pName
  }
  if (g === "tag") {
    var tag = taskPrimaryTag(task).toLowerCase()
    return tag === "" ? "z_none" : ("a_" + tag)
  }
  if (g === "default") {
    if (quickView === "today") {
      return taskIsOverdue(task) ? "1" : "2"
    }
    return "0"
  }
  return "0"
}

function compareTasks(a, b, sortBy) {
  if (sortBy === "priority") {
    var aPriority = a && typeof a.priority === "number" ? a.priority : 1
    var bPriority = b && typeof b.priority === "number" ? b.priority : 1
    if (aPriority !== bPriority) return bPriority - aPriority

    var aDue = a && a.due && a.due.date ? String(a.due.date) : ""
    var bDue = b && b.due && b.due.date ? String(b.due.date) : ""
    if (aDue !== bDue) {
      if (aDue === "") return 1
      if (bDue === "") return -1
      return aDue < bDue ? -1 : 1
    }

    var aContent = safeTrim(a && a.content).toLowerCase()
    var bContent = safeTrim(b && b.content).toLowerCase()
    if (aContent !== bContent) return aContent < bContent ? -1 : 1
    return 0
  }

  if (sortBy === "name") {
    var aContent = safeTrim(a && a.content).toLowerCase()
    var bContent = safeTrim(b && b.content).toLowerCase()
    if (aContent !== bContent) return aContent < bContent ? -1 : 1

    var aDue = a && a.due && a.due.date ? String(a.due.date) : ""
    var bDue = b && b.due && b.due.date ? String(b.due.date) : ""
    if (aDue !== bDue) {
      if (aDue === "") return 1
      if (bDue === "") return -1
      return aDue < bDue ? -1 : 1
    }

    var aPriority = a && typeof a.priority === "number" ? a.priority : 1
    var bPriority = b && typeof b.priority === "number" ? b.priority : 1
    if (aPriority !== bPriority) return bPriority - aPriority
    return 0
  }

  if (sortBy === "order") {
    var aOrder = a && typeof a.order === "number" ? a.order : (a && typeof a.child_order === "number" ? a.child_order : 0)
    var bOrder = b && typeof b.order === "number" ? b.order : (b && typeof b.child_order === "number" ? b.child_order : 0)
    if (aOrder !== bOrder) return aOrder - bOrder

    var aContent = safeTrim(a && a.content).toLowerCase()
    var bContent = safeTrim(b && b.content).toLowerCase()
    if (aContent !== bContent) return aContent < bContent ? -1 : 1
    return 0
  }

  // Default: due_date
  var aDue = a && a.due && a.due.date ? String(a.due.date) : ""
  var bDue = b && b.due && b.due.date ? String(b.due.date) : ""
  if (aDue !== bDue) {
    if (aDue === "") return 1
    if (bDue === "") return -1
    return aDue < bDue ? -1 : 1
  }

  var aPriority = a && typeof a.priority === "number" ? a.priority : 1
  var bPriority = b && typeof b.priority === "number" ? b.priority : 1
  if (aPriority !== bPriority) return bPriority - aPriority

  var aContent = safeTrim(a && a.content).toLowerCase()
  var bContent = safeTrim(b && b.content).toLowerCase()
  if (aContent !== bContent) return aContent < bContent ? -1 : 1
  return 0
}

// Tasks sorted by chosen sortBy and partitioned by groupBy.
// sortBy: "due_date" | "priority" | "name" | "order"
// groupBy: "default" | "date" | "priority" | "project" | "tag" | "none"
function sortedTasks(tasks, sortBy, groupBy, quickView, projectsMap) {
  var list = (tasks || []).slice()
  var sBy = sortBy || "due_date"
  var gBy = groupBy || "default"
  var qView = quickView || "today"

  list.sort(function(a, b) {
    if (gBy !== "none") {
      var aGroup = groupSortOrder(a, gBy, qView, projectsMap)
      var bGroup = groupSortOrder(b, gBy, qView, projectsMap)
      if (aGroup !== bGroup) return aGroup < bGroup ? -1 : 1
    }
    return compareTasks(a, b, sBy)
  })
  return list
}

// Heuristic only — Quick Add's own NLP (see /tasks/quick) does the real
// parsing server-side. This just decides whether *we* should tack on
// " today" before sending, so a bare "Buy milk" defaults to due today
// instead of no due date, without stomping on a date the user already typed
// ("tomorrow", "next Monday", "3/5", "at 5pm", a deadline in {}, etc.).
var DUE_HINT_RE = /\b(today|tonight|tomorrow|tmrw|tom|next|mon|tue|wed|thu|fri|sat|sun|monday|tuesday|wednesday|thursday|friday|saturday|sunday|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\b|\d{1,2}[\/\-]\d{1,2}|\d{1,2}\s*(am|pm)\b|\bat\s+\d|\bin\s+\d+\s*(day|week|hour|min)|\{[^}]*\}/i

function quickAddHasDueHint(text) {
  return DUE_HINT_RE.test(text)
}

// Relative time for the header's SYNCED stat. `epochMs` is 0 before the
// first successful fetch ever lands.
function formatRelativeTime(epochMs) {
  if (!epochMs) return "never"
  var deltaSec = Math.max(0, Math.round((Date.now() - epochMs) / 1000))
  if (deltaSec < 45) return "just now"
  var deltaMin = Math.round(deltaSec / 60)
  if (deltaMin < 60) return deltaMin + "m ago"
  var deltaHour = Math.round(deltaMin / 60)
  if (deltaHour < 24) return deltaHour + "h ago"
  var deltaDay = Math.round(deltaHour / 24)
  return deltaDay + "d ago"
}

// curl exits non-zero with an empty stdout body on HTTP errors (-f), so the
// only signal available for a friendly message is the exit code and
// whatever curl printed to stderr.
function errorMessageForExit(exitCode, stderrText) {
  var text = String(stderrText || "")
  if (text.indexOf("401") !== -1 || text.indexOf("403") !== -1)
    return "Todoist rejected the API token — check it in Settings."
  if (text.indexOf("Could not resolve host") !== -1 || text.indexOf("Couldn't connect") !== -1
    || text.indexOf("Failed to connect") !== -1 || text.indexOf("Network is unreachable") !== -1)
    return "Couldn't reach Todoist — check your connection."
  if (exitCode === 28) return "Todoist took too long to respond."
  var firstLine = text.split("\n")[0]
  return "Something went wrong talking to Todoist" + (firstLine !== "" ? (": " + firstLine) : ".")
}
