Feature: Time on the sheet
  Like a teletype that stamps the clock, the sheet shows the time only when it
  tells you something: where the talk began, and where it picked up again after
  a pause of two minutes or more. Marks always sit between lines.
  (In these scenarios a pause is made a few seconds long.)

  Scenario: The sheet starts with the time
    Given Morton is in a new room
    When Morton types "hi"
    Then Morton sees 1 time mark
    And the time mark is above the line "hi"

  Scenario: No marks while the talk keeps going
    Given Morton and Krum are in a new room where a pause is 3 seconds
    When Morton types "one"
    And Morton presses Enter
    And Krum types "two"
    Then Morton sees 1 time mark
    And Krum sees 1 time mark

  Scenario: The time is printed after a pause
    Given Morton and Krum are in a new room where a pause is 3 seconds
    When Morton types "before"
    And Morton presses Enter
    And nobody types for 4 seconds
    And Krum types "after"
    Then Morton sees 2 time marks
    And the last time mark is above the line "after"
    And the sheet reads:
      """
      before
      after
      """

  Scenario: A pause in the middle of a line puts the mark above that line
    Given Morton is in a new room where a pause is 3 seconds
    When Morton types "look"
    And Morton presses Enter
    And Morton types "on the "
    And nobody types for 4 seconds
    And Morton types "drive"
    Then Morton sees 2 time marks
    And the last time mark is above the line "on the drive"

  Scenario: Two pauses around one line leave one mark
    Given Morton is in a new room where a pause is 3 seconds
    When Morton types "look"
    And Morton presses Enter
    And nobody types for 4 seconds
    And Morton types "on the "
    And nobody types for 4 seconds
    And Morton types "drive"
    Then Morton sees 2 time marks
    And the last time mark is above the line "on the drive"

  Scenario: A newcomer sees the same marks
    Given Morton is in a new room where a pause is 3 seconds
    When Morton types "early"
    And Morton presses Enter
    And nobody types for 4 seconds
    And Morton types "late"
    And Krum joins the room
    Then Krum sees 2 time marks

  Scenario: Hovering a letter shows who typed it and when
    Given Morton and Krum are in a new room
    When Krum types "x"
    And Morton hovers over the letter "x"
    Then Morton sees the tooltip "Krum" with the time
