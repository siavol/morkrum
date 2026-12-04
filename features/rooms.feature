Feature: Rooms
  A room is just a link. It lives while someone is in it;
  when the last person leaves, the sheet is gone.

  @smoke
  Scenario: Starting a new sheet
    Given a visitor opens the home page
    When the visitor clicks "New sheet"
    Then the visitor is in a room with a name like "blue-otter-42"

  Scenario: A newcomer sees the whole sheet
    Given Morton is in a new room
    When Morton types "before you came"
    And Krum joins the room
    Then Krum sees the sheet "before you came"

  Scenario: The sheet is gone when everyone leaves
    Given Morton is in a new room
    When Morton types "ephemeral"
    And Morton leaves the room
    And Krum joins the room
    Then Krum sees an empty sheet
