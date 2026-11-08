import Foundation

public enum ZavorthRemindersCommand: String, Codable, Sendable {
    case list = "reminders.list"
    case add = "reminders.add"
}

public enum ZavorthReminderStatusFilter: String, Codable, Sendable {
    case incomplete
    case completed
    case all
}

public struct ZavorthRemindersListParams: Codable, Sendable, Equatable {
    public var status: ZavorthReminderStatusFilter?
    public var limit: Int?

    public init(status: ZavorthReminderStatusFilter? = nil, limit: Int? = nil) {
        self.status = status
        self.limit = limit
    }
}

public struct ZavorthRemindersAddParams: Codable, Sendable, Equatable {
    public var title: String
    public var dueISO: String?
    public var notes: String?
    public var listId: String?
    public var listName: String?

    public init(
        title: String,
        dueISO: String? = nil,
        notes: String? = nil,
        listId: String? = nil,
        listName: String? = nil)
    {
        self.title = title
        self.dueISO = dueISO
        self.notes = notes
        self.listId = listId
        self.listName = listName
    }
}

public struct ZavorthReminderPayload: Codable, Sendable, Equatable {
    public var identifier: String
    public var title: String
    public var dueISO: String?
    public var completed: Bool
    public var listName: String?

    public init(
        identifier: String,
        title: String,
        dueISO: String? = nil,
        completed: Bool,
        listName: String? = nil)
    {
        self.identifier = identifier
        self.title = title
        self.dueISO = dueISO
        self.completed = completed
        self.listName = listName
    }
}

public struct ZavorthRemindersListPayload: Codable, Sendable, Equatable {
    public var reminders: [ZavorthReminderPayload]

    public init(reminders: [ZavorthReminderPayload]) {
        self.reminders = reminders
    }
}

public struct ZavorthRemindersAddPayload: Codable, Sendable, Equatable {
    public var reminder: ZavorthReminderPayload

    public init(reminder: ZavorthReminderPayload) {
        self.reminder = reminder
    }
}
