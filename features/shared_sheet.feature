Feature: Shared sheet
  Everyone in a room types on one sheet of paper.
  There is no send button: every key prints for everyone at once,
  in the order the server receives it.

  @smoke
  Scenario: Letters print for everyone in the same order
    Given Morton and Krum are in a new room
    When Morton types "Hello, "
    And Krum types "hi there"
    Then Morton and Krum see the same sheet
    And the sheet reads "Hello, hi there"

  Scenario: Each person prints in their own colour
    Given Morton and Krum are in a new room
    When Morton types "ink"
    And Krum types "INK"
    Then the letters "ink" are in Morton's colour
    And the letters "INK" are in Krum's colour

  Scenario: Enter starts a new line for everyone
    Given Morton and Krum are in a new room
    When Morton types "first line"
    And Morton presses Enter
    And Krum types "second line"
    Then the sheet reads:
      """
      first line
      second line
      """

  Scenario: There is no backspace
    Given Morton is in a new room
    When Morton types "Helo"
    And Morton presses Backspace
    Then the sheet reads "Helo"

  Scenario: Pasting does nothing
    Given Morton is in a new room
    When Morton pastes "a whole paragraph"
    And Morton types "typed"
    Then the sheet reads "typed"
