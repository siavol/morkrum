Feature: Site icon
  Morkrum has its own icon: a piece of punched tape, each row of holes
  a letter in another participant's ink. It shows in the browser tab and
  on a phone's home screen.

  Scenario Outline: Every page shows the Morkrum icon in the tab
    Given a visitor opens <page>
    Then the tab shows the Morkrum icon

    Examples:
      | page            |
      | the home page   |
      | a room          |
      | the stats page  |
      | the admin page  |

  Scenario: A phone can put Morkrum on the home screen with its icon
    Given a visitor opens the home page
    Then the page offers a home-screen icon
    And the app manifest names Morkrum with icons of 192 and 512 pixels
