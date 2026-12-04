Feature: Source code
  Morkrum is open source. A small GitHub mark leads to the code,
  on the home page and in every room.

  Scenario: The home page links to the source
    Given a visitor opens the home page
    Then the visitor sees a "Source on GitHub" link to "https://github.com/siavol/morkrum"

  Scenario: A room links to the source from the header
    Given Morton is in a new room
    Then Morton sees a "Source on GitHub" link to "https://github.com/siavol/morkrum" in the header

  Scenario: On a phone the GitHub mark shares the first header row with Share
    Given Morton is in a new room on a desktop
    And Krum is in the room on a phone
    Then Krum sees a "Source on GitHub" link to "https://github.com/siavol/morkrum" in the header
    And Krum sees the GitHub mark on the same row as the Share button
