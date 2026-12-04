Feature: Rooms
  A room is just a link. The sheet stays when everyone leaves, so a link posted
  somewhere still shows the talk to whoever comes by later. It is erased once
  nobody has typed on it for 30 days. (In these scenarios: a few seconds.)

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

  Scenario: Letters of someone who left keep their name and colour
    Given Morton and Krum are in a new room
    When Krum types "bye"
    And Krum leaves the room
    And Baudot joins the room
    Then the letters "bye" are in the colour Morton sees for them
    And Baudot hovers over the letter "b"
    And Baudot sees the tooltip "Krum"

  Scenario: The sheet waits for whoever comes next
    Given Morton is in a new room
    When Morton types "see you later"
    And Morton leaves the room
    And Krum joins the room
    Then Krum sees the sheet "see you later"
    And Krum reads "Kept for"
    And Krum reads "after the last keystroke."

  Scenario: A sheet nobody types on is erased
    Given Morton is in a new room
    When Morton types "ephemeral"
    And Morton leaves the room
    And nobody comes by for longer than a sheet is kept
    And Krum joins the room
    Then Krum sees an empty sheet

  Scenario: A tab left open does not keep the sheet forever
    Given Morton is in a new room
    When Morton types "anyone?"
    And nobody comes by for longer than a sheet is kept
    Then Morton sees an empty sheet

  Scenario: Someone who comes back later can carry on
    Given Morton is in a new room
    When Morton types "first"
    And Morton leaves the room
    And Krum joins the room
    And Krum types " second"
    Then the sheet reads "first second"

  Scenario: Leaving a room for the home page
    Given Morton is in a new room
    When Morton clicks "Morkrum" in the header
    Then Morton is on the home page

  Scenario: Leaving a room for the home page with the keyboard
    Given Morton is in a new room
    When Morton tabs to "Morkrum" in the header and presses Enter
    Then Morton is on the home page

  Scenario: Leaving a room for the home page on a phone
    Given Morton is in a new room on a desktop
    And Krum is in the room on a phone
    When Krum taps "Morkrum" in the header
    Then Krum is on the home page
    And Who's here shows only Morton to Morton
